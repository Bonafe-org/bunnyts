/**
 * Credential theft and brute force against a real listener and database.
 * Skipped unless WARREN_TEST_DATABASE_URL is set.
 */
import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { SQL } from "bun"
import { generateToken, hashToken } from "../src/auth.ts"
import { ensureBootstrapAdmin } from "../src/bootstrap.ts"
import { CLOSE, WORKER_SUBPROTOCOL } from "../src/domain/worker-protocol.ts"
import { type ServerOptions, startServer } from "../src/http/server.ts"
import { reveal } from "../src/redacted.ts"
import { type TaskContext, Worker } from "../src/workers/client.ts"
import { resetDatabase, SAMPLE_SECRETS, until } from "./helpers.ts"

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]
if (DB_URL === undefined) {
  console.warn("security integration tests skipped: set WARREN_TEST_DATABASE_URL")
}

describe.skipIf(DB_URL === undefined)("security", () => {
  let sql: SQL
  const adminToken = generateToken()

  beforeAll(async () => {
    sql = new SQL(DB_URL!)
    await resetDatabase(sql)
    await ensureBootstrapAdmin(sql, hashToken(adminToken))
  })
  afterAll(async () => {
    await sql.close()
  })

  /** A fresh listener, so each test starts with an empty failure count. */
  function listen(o: Partial<ServerOptions> = {}) {
    const server = startServer({ sql, host: "127.0.0.1", port: 0, ...o })
    const base = `http://127.0.0.1:${server.port}`
    async function call(
      method: string,
      path: string,
      headers: Record<string, string>,
      body?: unknown,
    ): Promise<{ status: number; json: any; headers: Headers; text: string }> {
      const res = await fetch(`${base}${path}`, {
        method,
        headers,
        ...(body !== undefined && { body: JSON.stringify(body) }),
      })
      const text = await res.text()
      let json: any = null
      try {
        json = JSON.parse(text)
      } catch {
        // Not JSON; callers look at `text`.
      }
      return { status: res.status, json, headers: res.headers, text }
    }
    const as = (token: string) => ({ authorization: `Bearer ${token}` })
    return { server, base, call, as }
  }

  const name = (kind: string) => `${kind}-${Bun.randomUUIDv7().slice(-12)}`

  describe("cross-origin access", () => {
    const PANEL = "http://127.0.0.1:2998"

    test("without a list no response can be read from another origin", async () => {
      const s = listen()
      try {
        const r = await s.call("POST", "/v1/projects", { ...s.as(adminToken), origin: PANEL })
        expect(r.headers.get("access-control-allow-origin")).toBeNull()
        const pre = await s.call("OPTIONS", "/v1/projects", {
          origin: PANEL,
          "access-control-request-method": "POST",
        })
        expect(pre.status).not.toBe(204)
        expect(pre.headers.get("access-control-allow-origin")).toBeNull()
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })

    test("a listed origin reads answers and refusals; any other reads nothing", async () => {
      const s = listen({ corsOrigins: [PANEL], rate: { perMinute: 6 } })
      try {
        const pre = await s.call("OPTIONS", "/v1/no/such/route", {
          origin: PANEL,
          "access-control-request-method": "POST",
          "access-control-request-headers": "authorization",
        })
        expect(pre.status).toBe(204)
        expect(pre.headers.get("access-control-allow-origin")).toBe(PANEL)

        const refused = await s.call("GET", "/v1/audit", { origin: PANEL })
        expect(refused.status).toBe(401)
        expect(refused.headers.get("access-control-allow-origin")).toBe(PANEL)

        const ok = await s.call("GET", "/v1/audit", { ...s.as(adminToken), origin: PANEL })
        expect(ok.status).toBe(200)
        expect(ok.headers.get("access-control-allow-origin")).toBe(PANEL)

        const other = await s.call("GET", "/v1/audit", {
          ...s.as(adminToken),
          origin: "https://evil.example",
        })
        expect(other.headers.get("access-control-allow-origin")).toBeNull()

        // The worker socket is not offered to pages.
        const socket = await s.call("GET", "/v1/worker/connect", { origin: PANEL })
        expect(socket.headers.get("access-control-allow-origin")).toBeNull()

        // A page told to slow down can read when to come back.
        let limited = await s.call("GET", "/v1/audit", { origin: PANEL })
        for (let i = 0; i < 6 && limited.status !== 429; i++) {
          limited = await s.call("GET", "/v1/audit", { origin: PANEL })
        }
        expect(limited.status).toBe(429)
        expect(limited.headers.get("access-control-allow-origin")).toBe(PANEL)
        expect(limited.headers.get("access-control-expose-headers")).toContain("retry-after")
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })
  })

  describe("brute force", () => {
    test("guessing is cut off, and a blocked address learns nothing from further guesses", async () => {
      const s = listen({ throttle: { maxFailures: 5, windowMs: 60_000, blockMs: 60_000 } })
      try {
        for (let i = 0; i < 5; i++) {
          const r = await s.call("POST", "/v1/projects", s.as(generateToken()))
          expect(r.status).toBe(401)
        }
        const blocked = await s.call("POST", "/v1/projects", s.as(generateToken()))
        expect(blocked.status).toBe(429)
        expect(blocked.json.error.code).toBe("too_many_attempts")
        const wait = Number(blocked.headers.get("retry-after"))
        expect(wait).toBeGreaterThan(0)
        expect(wait).toBeLessThanOrEqual(60)

        // The right token gets the same answer as a wrong one: no oracle while blocked.
        const valid = await s.call("POST", "/v1/actors", s.as(adminToken), {
          kind: "agent",
          name: name("agent"),
        })
        expect(valid.status).toBe(429)
        expect(valid.text).toBe(blocked.text)

        // A sustained attack examines no further guesses.
        const statuses = new Set<number>()
        for (let i = 0; i < 200; i++) {
          statuses.add((await s.call("GET", "/v1/projects/x", s.as(generateToken()))).status)
        }
        expect([...statuses]).toEqual([429])

        // Unauthenticated probes stay available.
        expect((await s.call("GET", "/healthz", {})).status).toBe(200)
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })

    test("the block lifts by itself and valid credentials work again", async () => {
      const s = listen({ throttle: { maxFailures: 3, windowMs: 60_000, blockMs: 1200 } })
      try {
        for (let i = 0; i < 3; i++) await s.call("GET", "/v1/projects/x", s.as(generateToken()))
        expect((await s.call("GET", "/v1/projects/x", s.as(adminToken))).status).toBe(429)
        await Bun.sleep(1300)
        const ok = await s.call("POST", "/v1/actors", s.as(adminToken), {
          kind: "agent",
          name: name("agent"),
        })
        expect(ok.status).toBe(201)
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })

    test("a success does not reset the count", async () => {
      const s = listen({ throttle: { maxFailures: 4, windowMs: 60_000, blockMs: 60_000 } })
      try {
        for (let i = 0; i < 3; i++) {
          await s.call("GET", "/v1/projects/x", s.as(generateToken()))
          const ok = await s.call("POST", "/v1/actors", s.as(adminToken), {
            kind: "agent",
            name: name("agent"),
          })
          expect(ok.status).toBe(201)
        }
        await s.call("GET", "/v1/projects/x", s.as(generateToken()))
        expect((await s.call("GET", "/v1/projects/x", s.as(adminToken))).status).toBe(429)
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })

    test("requests without a credential are refused but not counted", async () => {
      const s = listen({ throttle: { maxFailures: 3, windowMs: 60_000, blockMs: 60_000 } })
      try {
        for (let i = 0; i < 20; i++) {
          expect((await s.call("GET", "/v1/projects/x", {})).status).toBe(401)
        }
        const ok = await s.call("POST", "/v1/actors", s.as(adminToken), {
          kind: "agent",
          name: name("agent"),
        })
        expect(ok.status).toBe(201)
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })

    test("malformed credentials count as guesses", async () => {
      const s = listen({ throttle: { maxFailures: 4, windowMs: 60_000, blockMs: 60_000 } })
      try {
        const forms = [
          `Basic ${btoa(`admin:${adminToken}`)}`,
          `bearer ${adminToken}`,
          `Bearer  ${adminToken}`,
          "Bearer short",
        ]
        for (const authorization of forms) {
          expect((await s.call("GET", "/v1/projects/x", { authorization })).status).toBe(401)
        }
        expect((await s.call("GET", "/v1/projects/x", s.as(adminToken))).status).toBe(429)
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })

    test("the worker endpoint and the API share one count", async () => {
      const s = listen({ throttle: { maxFailures: 4, windowMs: 60_000, blockMs: 60_000 } })
      try {
        const upgrade = {
          upgrade: "websocket",
          connection: "Upgrade",
          "sec-websocket-version": "13",
          "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==",
          "sec-websocket-protocol": WORKER_SUBPROTOCOL,
        }
        for (let i = 0; i < 4; i++) {
          const r = await s.call("GET", "/v1/worker/connect", {
            ...upgrade,
            ...s.as(generateToken()),
          })
          expect(r.status).toBe(401)
        }
        const worker = await s.call("GET", "/v1/worker/connect", {
          ...upgrade,
          ...s.as(adminToken),
        })
        expect(worker.status).toBe(429)
        expect(worker.headers.get("retry-after")).not.toBeNull()
        expect((await s.call("GET", "/v1/projects/x", s.as(adminToken))).status).toBe(429)
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })

    test("a forged X-Forwarded-For does not escape the limit", async () => {
      const s = listen({ throttle: { maxFailures: 3, windowMs: 60_000, blockMs: 60_000 } })
      try {
        for (let i = 0; i < 3; i++) {
          await s.call("GET", "/v1/projects/x", {
            ...s.as(generateToken()),
            "x-forwarded-for": `203.0.113.${i}`,
          })
        }
        const r = await s.call("GET", "/v1/projects/x", {
          ...s.as(adminToken),
          "x-forwarded-for": "198.51.100.77",
        })
        expect(r.status).toBe(429)
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })

    test("behind a trusted proxy, clients are counted by the address the proxy reports", async () => {
      const s = listen({
        trustedProxy: true,
        throttle: { maxFailures: 3, windowMs: 60_000, blockMs: 60_000 },
      })
      try {
        // The attacker controls everything but the last entry, which the proxy appends.
        for (let i = 0; i < 3; i++) {
          await s.call("GET", "/v1/projects/x", {
            ...s.as(generateToken()),
            "x-forwarded-for": `10.9.9.${i}, 203.0.113.5`,
          })
        }
        const attacker = await s.call("GET", "/v1/projects/x", {
          ...s.as(adminToken),
          "x-forwarded-for": "10.1.2.3, 203.0.113.5",
        })
        expect(attacker.status).toBe(429)
        const other = await s.call(
          "POST",
          "/v1/actors",
          { ...s.as(adminToken), "x-forwarded-for": "203.0.113.5, 198.51.100.9" },
          { kind: "agent", name: name("agent") },
        )
        expect(other.status).toBe(201)
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })
  })

  describe("credential exposure", () => {
    test("a token in the URL, a cookie or the body is never accepted", async () => {
      const s = listen()
      try {
        for (const q of ["token", "access_token", "authorization", "bearer"]) {
          const r = await s.call("GET", `/v1/projects/x?${q}=${adminToken}`, {})
          expect(r.status).toBe(401)
        }
        const cookie = await s.call("GET", "/v1/projects/x", { cookie: `token=${adminToken}` })
        expect(cookie.status).toBe(401)
        const inBody = await s.call("POST", "/v1/actors", {}, { token: adminToken })
        expect(inBody.status).toBe(401)
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })

    test("nothing the server logs contains a token, a hash of one, or a rejected guess", async () => {
      const lines: string[] = []
      const capture = (...args: unknown[]) => void lines.push(args.map(String).join(" "))
      const spies = [
        spyOn(console, "log").mockImplementation(capture),
        spyOn(console, "warn").mockImplementation(capture),
        spyOn(console, "error").mockImplementation(capture),
      ]
      const secrets: string[] = [adminToken, hashToken(adminToken)]
      const s = listen()
      try {
        const actor = await s.call("POST", "/v1/actors", s.as(adminToken), {
          kind: "worker",
          name: name("worker"),
        })
        secrets.push(actor.json.token, hashToken(actor.json.token))
        const issued = await s.call(
          "POST",
          `/v1/actors/${actor.json.actor.id}/tokens`,
          s.as(actor.json.token),
          { expiresInSeconds: 600, revokeOthers: true },
        )
        expect(issued.status).toBe(201)
        secrets.push(issued.json.token, hashToken(issued.json.token))

        const guess = generateToken()
        secrets.push(guess, hashToken(guess))
        await s.call("GET", "/v1/projects/x", s.as(guess))
        await s.call("GET", `/v1/projects/x?token=${guess}`, {})
        // A caller's mistake: the token in the path, which the request log records.
        await s.call("GET", `/v1/projects/${guess}`, s.as(adminToken))
        await s.call("GET", `/v1/projects/${guess}`, {})
        // Revoked, and a body that is not valid JSON but contains a token.
        await s.call("GET", "/v1/projects/x", s.as(actor.json.token))
        await fetch(`${s.base}/v1/actors`, {
          method: "POST",
          headers: s.as(adminToken),
          body: `{"token": "${guess}"`,
        })
        await s.call("POST", "/v1/actors", s.as(adminToken), { kind: "agent", token: guess })
        await s.call("POST", `/v1/actors/${actor.json.actor.id}/disable`, s.as(adminToken))
      } finally {
        await s.server[Symbol.asyncDispose]()
        for (const spy of spies) spy.mockRestore()
      }
      expect(lines.length).toBeGreaterThan(5)
      const all = lines.join("\n")
      for (const secret of secrets) expect(all).not.toContain(secret)
      const password = new URL(DB_URL!).password
      if (password !== "") expect(all).not.toContain(password)
      expect(all.toLowerCase()).not.toContain("bearer ")
    })

    test("a token is returned once, and no error repeats what the caller sent", async () => {
      const s = listen()
      try {
        const actor = await s.call("POST", "/v1/actors", s.as(adminToken), {
          kind: "agent",
          name: name("agent"),
        })
        expect(actor.json.token).toMatch(/^wrn_/)
        // Creating it again is a conflict, not a second copy of the token.
        const again = await s.call("POST", "/v1/actors", s.as(adminToken), {
          kind: "agent",
          name: actor.json.actor.name,
        })
        expect(again.status).toBe(409)
        expect(again.text).not.toContain("wrn_")

        const guess = generateToken()
        const replies = [
          await s.call("GET", "/v1/projects/x", s.as(guess)),
          await s.call("POST", "/v1/actors", s.as(adminToken), { kind: "agent", token: guess }),
          await s.call("POST", `/v1/actors/${guess}/tokens`, s.as(adminToken), {}),
          await s.call("GET", `/v1/${guess}`, s.as(adminToken)),
        ]
        for (const r of replies) {
          expect(r.status).toBeGreaterThanOrEqual(400)
          expect(r.text).not.toContain(guess)
          expect(r.text).not.toContain(adminToken)
        }
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })

    test("responses are not cacheable", async () => {
      const s = listen()
      try {
        const replies = [
          await s.call("POST", "/v1/actors", s.as(adminToken), {
            kind: "agent",
            name: name("agent"),
          }),
          await s.call("GET", "/v1/projects/x", {}),
          await s.call("GET", "/v1/projects/x", s.as(adminToken)),
        ]
        expect(replies.map((r) => r.status)).toEqual([201, 401, 404])
        for (const r of replies) expect(r.headers.get("cache-control")).toBe("no-store")
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })

    test("the database holds hashes only, and no event carries a token", async () => {
      const s = listen()
      try {
        const actor = await s.call("POST", "/v1/actors", s.as(adminToken), {
          kind: "agent",
          name: name("agent"),
        })
        const issued = await s.call(
          "POST",
          `/v1/actors/${actor.json.actor.id}/tokens`,
          s.as(adminToken),
          {},
        )
        const dump = (await sql`
          SELECT coalesce(string_agg(row_to_json(t)::text, ' '), '') AS j FROM actor_token t`) as {
          j: string
        }[]
        const actors = (await sql`
          SELECT coalesce(string_agg(row_to_json(a)::text, ' '), '') AS j FROM actor a`) as {
          j: string
        }[]
        const events = (await sql`
          SELECT coalesce(string_agg(row_to_json(e)::text, ' '), '') AS j FROM event_log e`) as {
          j: string
        }[]
        const stored = dump[0]!.j + actors[0]!.j + events[0]!.j
        for (const t of [adminToken, actor.json.token, issued.json.token]) {
          expect(stored).not.toContain(t)
          expect(stored).not.toContain(t.slice(4))
          expect(dump[0]!.j).toContain(hashToken(t))
        }
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })
  })

  describe("stolen tokens", () => {
    test("a short-lived token cannot be traded for a longer-lived one", async () => {
      const s = listen()
      try {
        const actor = await s.call("POST", "/v1/actors", s.as(adminToken), {
          kind: "agent",
          name: name("agent"),
        })
        const id = actor.json.actor.id
        const short = await s.call("POST", `/v1/actors/${id}/tokens`, s.as(adminToken), {
          expiresInSeconds: 120,
        })
        const limit = new Date(short.json.expiresAt).getTime()

        for (const body of [{}, { expiresInSeconds: 86_400 }, { expiresInSeconds: 31_000_000 }]) {
          const r = await s.call("POST", `/v1/actors/${id}/tokens`, s.as(short.json.token), body)
          expect(r.status).toBe(201)
          expect(r.json.expiresAt).not.toBeNull()
          expect(new Date(r.json.expiresAt).getTime()).toBeLessThanOrEqual(limit + 1000)
          // And the new one is bound the same way.
          const next = await s.call("POST", `/v1/actors/${id}/tokens`, s.as(r.json.token), {})
          expect(new Date(next.json.expiresAt).getTime()).toBeLessThanOrEqual(limit + 1000)
        }

        // Asking for less is honoured.
        const less = await s.call("POST", `/v1/actors/${id}/tokens`, s.as(short.json.token), {
          expiresInSeconds: 60,
        })
        expect(new Date(less.json.expiresAt).getTime()).toBeLessThan(limit)

        // An admin acting on someone else is not bound by the admin's own token.
        const admin = await s.call("POST", `/v1/actors/${id}/tokens`, s.as(adminToken), {})
        expect(admin.json.expiresAt).toBeNull()
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })

    test("one actor's token cannot issue, rotate or disable for another", async () => {
      const s = listen()
      try {
        const make = async () =>
          (
            await s.call("POST", "/v1/actors", s.as(adminToken), {
              kind: "agent",
              name: name("agent"),
            })
          ).json
        const thief = await make()
        const victim = await make()
        const issue = await s.call(
          "POST",
          `/v1/actors/${victim.actor.id}/tokens`,
          s.as(thief.token),
          { revokeOthers: true },
        )
        expect(issue.status).toBe(403)
        const disable = await s.call(
          "POST",
          `/v1/actors/${victim.actor.id}/disable`,
          s.as(thief.token),
        )
        expect(disable.status).toBe(403)
        const create = await s.call("POST", "/v1/actors", s.as(thief.token), {
          kind: "service",
          name: name("service"),
        })
        expect(create.status).toBe(403)
        // The victim's token still works.
        const still = await s.call(
          "POST",
          `/v1/actors/${victim.actor.id}/tokens`,
          s.as(victim.token),
          {},
        )
        expect(still.status).toBe(201)
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })

    test("after a leak, rotation cuts off every copy at once", async () => {
      const s = listen()
      try {
        const actor = await s.call("POST", "/v1/actors", s.as(adminToken), {
          kind: "agent",
          name: name("agent"),
        })
        const id = actor.json.actor.id
        // The thief mints more tokens with the stolen one.
        const minted: string[] = [actor.json.token]
        for (let i = 0; i < 3; i++) {
          const r = await s.call("POST", `/v1/actors/${id}/tokens`, s.as(actor.json.token), {})
          minted.push(r.json.token)
        }
        const fresh = await s.call("POST", `/v1/actors/${id}/tokens`, s.as(adminToken), {
          revokeOthers: true,
        })
        expect(fresh.json.revokedTokens).toBe(4)
        for (const t of minted) {
          expect((await s.call("POST", `/v1/actors/${id}/tokens`, s.as(t), {})).status).toBe(401)
        }
        expect(
          (await s.call("POST", `/v1/actors/${id}/tokens`, s.as(fresh.json.token), {})).status,
        ).toBe(201)
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })
  })

  /** A project with a worker that holds one running task, and that task's credential. */
  async function execution(s: ReturnType<typeof listen>) {
    const owner = (
      await s.call("POST", "/v1/actors", s.as(adminToken), { kind: "human", name: name("human") })
    ).json
    const w = (
      await s.call("POST", "/v1/actors", s.as(adminToken), {
        kind: "worker",
        name: name("worker"),
      })
    ).json
    const project = async () => {
      const p = await s.call("POST", "/v1/projects", s.as(owner.token), {
        slug: `sec-${Bun.randomUUIDv7().slice(-12)}`,
        name: "Sec",
      })
      await s.call(
        "PUT",
        `/v1/projects/${p.json.project.id}/members/${w.actor.id}`,
        s.as(owner.token),
        {
          role: "member",
        },
      )
      return p.json.project.id as string
    }
    const projectId = await project()
    const otherProjectId = await project()
    let ctx: TaskContext | undefined
    let finish: (result: Record<string, unknown>) => void = () => {}
    const worker = new Worker({
      url: `${s.base.replace("http", "ws")}/v1/worker/connect`,
      token: w.token,
      handlers: {
        hold: (c) => {
          ctx = c
          return new Promise((resolve) => (finish = resolve))
        },
      },
      reconnectMs: 50,
    })
    await worker.start()
    const task = await s.call("POST", `/v1/projects/${projectId}/tasks`, s.as(owner.token), {
      kind: "hold",
    })
    expect(task.status).toBe(201)
    await until(() => ctx !== undefined)
    return {
      owner,
      worker,
      workerActor: w,
      projectId,
      otherProjectId,
      taskId: task.json.task.id as string,
      credential: reveal(ctx!.credential),
      ctx: ctx!,
      finish: (r: Record<string, unknown>) => finish(r),
    }
  }

  describe("execution credentials", () => {
    test("reach only their task's project, and only what an execution needs", async () => {
      const s = listen()
      try {
        const e = await execution(s)
        const as = s.as(e.credential)
        expect(e.credential).not.toBe(e.workerActor.token)

        const reservation = { id: Bun.randomUUIDv7(), taskId: e.taskId, maxTokens: 1000 }
        const ok = await s.call("POST", `/v1/projects/${e.projectId}/reservations`, as, reservation)
        expect(ok.status).toBe(201)
        const settle = await s.call(
          "POST",
          `/v1/projects/${e.projectId}/reservations/${reservation.id}/settle`,
          as,
        )
        expect(settle.status).toBe(200)

        const refused: [string, string, unknown?][] = [
          // Another project the same worker belongs to.
          [
            "POST",
            `/v1/projects/${e.otherProjectId}/reservations`,
            { ...reservation, id: Bun.randomUUIDv7() },
          ],
          // Reading, creating work, and identity.
          ["GET", `/v1/projects/${e.projectId}`],
          ["GET", `/v1/projects/${e.projectId}/events`],
          ["GET", `/v1/projects/${e.projectId}/tasks/${e.taskId}`],
          ["POST", `/v1/projects/${e.projectId}/tasks`, { kind: "hold" }],
          ["POST", `/v1/projects/${e.projectId}/events`, { type: "x.y", payload: {} }],
          ["POST", "/v1/projects", { slug: "nope-nope", name: "x" }],
          ["POST", `/v1/actors/${e.workerActor.actor.id}/tokens`, {}],
          ["POST", "/v1/actors", { kind: "agent", name: name("agent") }],
        ]
        for (const [method, path, body] of refused) {
          const r = await s.call(method, path, as, body)
          expect([path, r.status]).toEqual([path, 403])
        }

        // Pacing names its project in the body: another project is refused there too.
        const admission = (projectId: string) => ({
          id: Bun.randomUUIDv7(),
          projectId,
          model: "m",
          estimatedInputTokens: 1,
          estimatedOutputTokens: 1,
        })
        const elsewhere = await s.call(
          "POST",
          "/v1/governor/providers/acme/admissions",
          as,
          admission(e.otherProjectId),
        )
        expect(elsewhere.status).toBe(403)
        const here = await s.call(
          "POST",
          "/v1/governor/providers/acme/admissions",
          as,
          admission(e.projectId),
        )
        expect(here.status).not.toBe(403)
        expect(here.status).not.toBe(401)

        // It cannot open a worker connection either.
        const socket = await s.call("GET", "/v1/worker/connect", {
          ...as,
          upgrade: "websocket",
          connection: "Upgrade",
          "sec-websocket-version": "13",
          "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==",
          "sec-websocket-protocol": WORKER_SUBPROTOCOL,
        })
        expect(socket.status).toBe(403)
        e.finish({})
        await e.worker[Symbol.asyncDispose]()
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })

    test("do not reach the repository index, which the worker's own token can write", async () => {
      const s = listen()
      try {
        const e = await execution(s)
        const as = s.as(e.credential)
        const own = s.as(e.workerActor.token)
        const base = `/v1/projects/${e.projectId}/repositories`
        const file = { path: "a.ts", hash: "ab".repeat(32), bytes: 1, language: "typescript" }

        // The worker itself is a member and not an agent, so it may index.
        const created = await s.call("POST", base, own, { name: "main" })
        expect(created.status).toBe(201)
        const repo = `${base}/${created.json.repository.id}`
        const started = await s.call("POST", `${repo}/snapshots`, own, {})
        expect(started.status).toBe(201)
        const snapshot = `${repo}/snapshots/${started.json.snapshot.id}`
        expect((await s.call("POST", `${snapshot}/batch`, own, { files: [file] })).status).toBe(200)

        // The credential handed to the code it runs gets nothing: no read, no write.
        const refused: [string, string, unknown?][] = [
          ["GET", base],
          ["POST", base, { name: "planted" }],
          ["GET", repo],
          ["GET", `${repo}/files`],
          ["GET", `${repo}/symbols?q=a`],
          ["GET", `${repo}/outline?path=a.ts`],
          ["GET", `${repo}/dependencies?path=a.ts`],
          ["GET", `${repo}/dependents?path=a.ts`],
          ["GET", `${repo}/impact?path=a.ts`],
          ["GET", `${repo}/duplicates`],
          ["POST", `${repo}/snapshots`, {}],
          ["POST", `${snapshot}/batch`, { files: [{ ...file, path: "planted.ts" }] }],
          ["POST", `${snapshot}/complete`],
          ["POST", `${snapshot}/abandon`],
        ]
        for (const [method, path, body] of refused) {
          const r = await s.call(method, path, as, body)
          expect([path, r.status]).toEqual([path, 403])
        }
        const status = await s.call("GET", repo, own)
        expect(status.json.building.state).toBe("building")
        const files = await s.call("GET", `${repo}/files`, own)
        expect(files.json.files.map((f: { path: string }) => f.path)).toEqual(["a.ts"])
        expect((await s.call("GET", base, own)).json.repositories).toHaveLength(1)
        e.finish({})
        await e.worker[Symbol.asyncDispose]()
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })

    test("stop working the moment the task ends", async () => {
      const s = listen()
      try {
        const e = await execution(s)
        const as = s.as(e.credential)
        const body = () => ({ id: Bun.randomUUIDv7(), maxTokens: 10 })
        const path = `/v1/projects/${e.projectId}/reservations`
        expect((await s.call("POST", path, as, body())).status).toBe(201)
        e.finish({ done: true })
        await until(async () => {
          const t = await s.call(
            "GET",
            `/v1/projects/${e.projectId}/tasks/${e.taskId}`,
            s.as(e.owner.token),
          )
          return t.json.task.state === "succeeded"
        })
        expect((await s.call("POST", path, as, body())).status).toBe(401)
        // The worker's own token is unaffected.
        const own = await s.call("POST", path, s.as(e.workerActor.token), body())
        expect(own.status).toBe(201)
        await e.worker[Symbol.asyncDispose]()
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })

    test("stop working when the lease is lost", async () => {
      // Long enough that a slow machine does not lose the lease before the first call.
      const s = listen({ hub: { heartbeatMs: 500, leaseTtlMs: 5000, sweepMs: 200 } })
      try {
        const e = await execution(s)
        const path = `/v1/projects/${e.projectId}/reservations`
        const body = () => ({ id: Bun.randomUUIDv7(), maxTokens: 10 })
        expect((await s.call("POST", path, s.as(e.credential), body())).status).toBe(201)
        // The worker dies without reporting; the lease expires.
        await e.worker[Symbol.asyncDispose]()
        await until(
          async () => (await s.call("POST", path, s.as(e.credential), body())).status === 401,
          30_000,
        )
        const stored = (await sql`
          SELECT count(*)::int AS n FROM actor_token WHERE lease_id IS NOT NULL
            AND actor_id = ${e.workerActor.actor.id}`) as { n: number }[]
        expect(stored[0]!.n).toBe(1)
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
      // Longer than the default: the lease has to run out first.
    }, 60_000)

    test("are not printable from the task context, and are stored hashed", async () => {
      const s = listen()
      try {
        const e = await execution(s)
        expect(Bun.inspect(e.ctx, { depth: 10 })).not.toContain(e.credential)
        expect(JSON.stringify(e.ctx)).not.toContain(e.credential)
        expect(`${e.ctx.credential}`).toBe("<redacted>")
        const dump = (await sql`
          SELECT coalesce(string_agg(row_to_json(t)::text, ' '), '') AS j FROM actor_token t`) as {
          j: string
        }[]
        expect(dump[0]!.j).not.toContain(e.credential)
        expect(dump[0]!.j).toContain(hashToken(e.credential))
        const events = (await sql`
          SELECT coalesce(string_agg(row_to_json(x)::text, ' '), '') AS j FROM event_log x`) as {
          j: string
        }[]
        expect(events[0]!.j).not.toContain(e.credential)
        e.finish({})
        await e.worker[Symbol.asyncDispose]()
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })
  })

  describe("secrets in stored data", () => {
    test("a request that would store a credential is refused, naming the field only", async () => {
      const s = listen()
      try {
        const e = await execution(s)
        const as = s.as(e.owner.token)
        for (const [label, secret] of Object.entries(SAMPLE_SECRETS)) {
          const attempts: [string, unknown, string][] = [
            [
              `/v1/projects/${e.projectId}/tasks`,
              { kind: "hold", input: { env: { KEY: secret } } },
              "input.env.KEY",
            ],
            [
              `/v1/projects/${e.projectId}/events`,
              { type: "build.finished", payload: { log: [`ok`, `token ${secret} used`] } },
              "payload.log[1]",
            ],
          ]
          for (const [path, body, where] of attempts) {
            const r = await s.call("POST", path, as, body)
            expect([label, r.status]).toEqual([label, 422])
            expect(r.json.error.code).toBe("secret_detected")
            expect(r.json.error.message).toContain(where)
            expect(r.text).not.toContain(secret)
          }
        }
        const stored = (await sql`
          SELECT (SELECT coalesce(string_agg(input::text, ' '), '') FROM task) ||
                 (SELECT coalesce(string_agg(row_to_json(x)::text, ' '), '') FROM event_log x) AS j`) as {
          j: string
        }[]
        for (const secret of Object.values(SAMPLE_SECRETS))
          expect(stored[0]!.j).not.toContain(secret)
        e.finish({})
        await e.worker[Symbol.asyncDispose]()
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })

    test("a credential in what a worker reports is masked before it is stored or published", async () => {
      const s = listen()
      try {
        const e = await execution(s)
        const secret = SAMPLE_SECRETS.anthropic
        e.ctx.progress({ message: `calling the model with ${secret}` })
        e.finish({ output: `done using ${secret}`, nested: { [secret]: [secret] }, n: 3 })
        const done = async () =>
          (
            await s.call(
              "GET",
              `/v1/projects/${e.projectId}/tasks/${e.taskId}`,
              s.as(e.owner.token),
            )
          ).json.task
        await until(async () => (await done()).state === "succeeded")
        const task = await done()
        expect(JSON.stringify(task)).not.toContain(secret)
        expect(task.result.n).toBe(3)
        expect(task.result.output).toBe("done using <redacted>")
        const events = (await sql`
          SELECT coalesce(string_agg(row_to_json(x)::text, ' '), '') AS j FROM event_log x
          WHERE x.project_id = ${e.projectId}`) as { j: string }[]
        expect(events[0]!.j).toContain("calling the model with <redacted>")
        expect(events[0]!.j).not.toContain(secret)
        await e.worker[Symbol.asyncDispose]()
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })

    test("a failure message carrying a credential is masked too", async () => {
      const s = listen()
      try {
        const e = await execution(s)
        const secret = SAMPLE_SECRETS.urlPassword
        // The held handler resolves; a second task fails with the secret in its message.
        e.finish({})
        await e.worker[Symbol.asyncDispose]()
        const failing = new Worker({
          url: `${s.base.replace("http", "ws")}/v1/worker/connect`,
          token: e.workerActor.token,
          handlers: {
            boom: () => Promise.reject(new Error(`cannot connect to ${secret}/x`)),
          },
          reconnectMs: 50,
        })
        await failing.start()
        const t = await s.call("POST", `/v1/projects/${e.projectId}/tasks`, s.as(e.owner.token), {
          kind: "boom",
          maxAttempts: 1,
        })
        const read = async () =>
          (
            await s.call(
              "GET",
              `/v1/projects/${e.projectId}/tasks/${t.json.task.id}`,
              s.as(e.owner.token),
            )
          ).json.task
        await until(async () => (await read()).state === "failed")
        const task = await read()
        expect(task.error).toContain("<redacted>")
        expect(JSON.stringify(task)).not.toContain(secret)
        await failing[Symbol.asyncDispose]()
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })
  })

  describe("request flood", () => {
    test("an address over the limit is refused before authentication, probes excepted", async () => {
      const s = listen({ rate: { perMinute: 30 } })
      try {
        const statuses: number[] = []
        for (let i = 0; i < 40; i++) {
          statuses.push((await s.call("GET", "/v1/projects/x", s.as(adminToken))).status)
        }
        expect(statuses.slice(0, 30).every((x) => x === 404)).toBe(true)
        expect(statuses.slice(30).every((x) => x === 429)).toBe(true)
        const refused = await s.call("GET", "/v1/projects/x", s.as(adminToken))
        expect(refused.json.error.code).toBe("rate_limited")
        expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0)
        // The worker endpoint is covered by the same limit.
        expect((await s.call("GET", "/v1/worker/connect", s.as(adminToken))).status).toBe(429)
        expect((await s.call("GET", "/healthz", {})).status).toBe(200)
        expect((await s.call("GET", "/readyz", {})).status).toBe(200)
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })

    test("refusals are logged with the address, ordinary requests are not", async () => {
      const lines: string[] = []
      const spy = spyOn(console, "log").mockImplementation(
        (...a: unknown[]) => void lines.push(a.map(String).join(" ")),
      )
      const s = listen({ rate: { perMinute: 5 } })
      try {
        await s.call("GET", "/v1/projects/x", s.as(adminToken))
        await s.call("GET", "/v1/projects/x", s.as(generateToken()))
        for (let i = 0; i < 8; i++) await s.call("GET", "/v1/projects/x", s.as(adminToken))
      } finally {
        await s.server[Symbol.asyncDispose]()
        spy.mockRestore()
      }
      const logs = lines.map((l) => JSON.parse(l) as Record<string, unknown>)
      const ok = logs.find((l) => l["status"] === 404)!
      expect(ok["address"]).toBeUndefined()
      const denied = logs.find((l) => l["status"] === 401)!
      expect(String(denied["address"])).toMatch(/127\.0\.0\.1|::1/)
      const flood = logs.filter((l) => l["msg"] === "rate limit reached")
      expect(flood).toHaveLength(1)
      expect(String(flood[0]!["address"])).toMatch(/127\.0\.0\.1|::1/)
    })
  })

  describe("revocation reaches open connections", () => {
    function socket(
      base: string,
      token: string,
    ): Promise<{ ws: WebSocket; closed: Promise<number> }> {
      const ws = new WebSocket(`${base.replace("http", "ws")}/v1/worker/connect`, {
        headers: { authorization: `Bearer ${token}` },
        protocols: [WORKER_SUBPROTOCOL],
      } as unknown as string[])
      const closed = new Promise<number>((resolve) => (ws.onclose = (ev) => resolve(ev.code)))
      return new Promise((resolve, reject) => {
        ws.onopen = () => resolve({ ws, closed })
        ws.onerror = () => reject(new Error("socket failed to open"))
      })
    }
    const within = <T>(p: Promise<T>, ms = 3000): Promise<T | "timeout"> =>
      Promise.race([p, Bun.sleep(ms).then(() => "timeout" as const)])

    test("disabling a worker closes its socket at once", async () => {
      const s = listen()
      try {
        const w = await s.call("POST", "/v1/actors", s.as(adminToken), {
          kind: "worker",
          name: name("worker"),
        })
        const { closed } = await socket(s.base, w.json.token)
        const r = await s.call("POST", `/v1/actors/${w.json.actor.id}/disable`, s.as(adminToken))
        expect(r.status).toBe(200)
        expect(await within(closed)).toBe(CLOSE.unauthorized)
        await expect(socket(s.base, w.json.token)).rejects.toThrow()
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })

    test("rotating with revokeOthers closes sockets opened with the old token", async () => {
      const s = listen()
      try {
        const w = await s.call("POST", "/v1/actors", s.as(adminToken), {
          kind: "worker",
          name: name("worker"),
        })
        const other = await s.call("POST", "/v1/actors", s.as(adminToken), {
          kind: "worker",
          name: name("worker"),
        })
        const stolen = await socket(s.base, w.json.token)
        const bystander = await socket(s.base, other.json.token)
        const fresh = await s.call(
          "POST",
          `/v1/actors/${w.json.actor.id}/tokens`,
          s.as(adminToken),
          { revokeOthers: true },
        )
        expect(await within(stolen.closed)).toBe(CLOSE.unauthorized)
        // Other workers are untouched, and the new token connects.
        expect(await within(bystander.closed, 300)).toBe("timeout")
        const again = await socket(s.base, fresh.json.token)
        again.ws.close()
        bystander.ws.close()
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })

    test("a socket is closed when the token that opened it expires", async () => {
      const s = listen({ hub: { sweepMs: 100 } })
      try {
        const w = await s.call("POST", "/v1/actors", s.as(adminToken), {
          kind: "worker",
          name: name("worker"),
        })
        // The API's shortest expiry is a minute, so the row is written directly.
        const token = generateToken()
        await sql`
          INSERT INTO actor_token (token_sha256, actor_id, expires_at)
          VALUES (${hashToken(token)}, ${w.json.actor.id}, now() + interval '1500 milliseconds')`
        const lasting = await socket(s.base, w.json.token)
        const expiring = await socket(s.base, token)
        expect(await within(expiring.closed, 4000)).toBe(CLOSE.unauthorized)
        // The same worker's socket on a token that does not expire stays.
        expect(await within(lasting.closed, 300)).toBe("timeout")
        lasting.ws.close()
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })

    test("a worker client stops instead of retrying a revoked token", async () => {
      const s = listen({ throttle: { maxFailures: 3, windowMs: 60_000, blockMs: 60_000 } })
      try {
        const w = await s.call("POST", "/v1/actors", s.as(adminToken), {
          kind: "worker",
          name: name("worker"),
        })
        const logs: string[] = []
        const worker = new Worker({
          url: `${s.base.replace("http", "ws")}/v1/worker/connect`,
          token: w.json.token,
          handlers: {},
          reconnectMs: 20,
          onLog: (m) => void logs.push(m),
        })
        await worker.start()
        await s.call("POST", `/v1/actors/${w.json.actor.id}/disable`, s.as(adminToken))
        await until(() => logs.some((m) => m.includes("credential revoked")), 3000)
        await Bun.sleep(400)
        // It did not hammer the endpoint: the address is not blocked.
        expect(logs.some((m) => m.includes("reconnecting"))).toBe(false)
        expect((await s.call("GET", "/v1/projects/x", s.as(adminToken))).status).toBe(404)
        expect(logs.join(" ")).not.toContain(w.json.token)
        await worker[Symbol.asyncDispose]()
      } finally {
        await s.server[Symbol.asyncDispose]()
      }
    })
  })

  describe("transport", () => {
    const openssl = Bun.which("openssl")
    if (openssl === null) console.warn("TLS listener test skipped: openssl not found")

    test.skipIf(openssl === null)("with a certificate the listener speaks TLS only", async () => {
      const dir = mkdtempSync(join(tmpdir(), "warren-tls-"))
      const certFile = join(dir, "cert.pem")
      const keyFile = join(dir, "key.pem")
      try {
        const made = Bun.spawnSync([
          openssl!,
          "req",
          "-x509",
          "-newkey",
          "ec",
          "-pkeyopt",
          "ec_paramgen_curve:prime256v1",
          "-nodes",
          "-days",
          "1",
          "-subj",
          "/CN=localhost",
          "-keyout",
          keyFile,
          "-out",
          certFile,
        ])
        expect(made.exitCode).toBe(0)
        const server = startServer({ sql, host: "127.0.0.1", port: 0, tls: { certFile, keyFile } })
        try {
          const ok = await fetch(`https://localhost:${server.port}/healthz`, {
            tls: { ca: await Bun.file(certFile).text() },
          })
          expect(ok.status).toBe(200)
          // A client that does not trust the certificate refuses to talk.
          await expect(fetch(`https://localhost:${server.port}/healthz`)).rejects.toThrow()
          // And plain HTTP gets no API response.
          const plain = await fetch(`http://127.0.0.1:${server.port}/v1/projects/x`, {
            headers: { authorization: `Bearer ${adminToken}` },
          }).then(
            (r) => r.status,
            () => "refused",
          )
          expect(plain === "refused" || (typeof plain === "number" && plain >= 400)).toBe(true)
          expect(plain).not.toBe(404)
        } finally {
          await server[Symbol.asyncDispose]()
        }
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  })
})
