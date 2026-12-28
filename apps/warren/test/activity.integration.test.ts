/**
 * Worker connections and pacing decisions are recorded as project events.
 * Skipped without WARREN_TEST_DATABASE_URL.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { SQL } from "bun"
import { generateToken, hashToken } from "../src/auth.ts"
import { ensureBootstrapAdmin } from "../src/bootstrap.ts"
import { startServer, type WarrenServer } from "../src/http/server.ts"
import { WORKER_SUBPROTOCOL } from "../src/domain/worker-protocol.ts"
import { reveal, Worker } from "../src/workers/client.ts"
import { resetDatabase, until } from "./helpers.ts"

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]

describe.skipIf(DB_URL === undefined)("activity recorded as events", () => {
  let sql: SQL
  let server: WarrenServer
  let base: string
  const admin = generateToken()
  let owner: { token: string }
  const realLog = console.log

  async function call(method: string, path: string, token: string, body?: unknown) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}` },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    return { status: res.status, json: (await res.json()) as any }
  }
  const actor = async (kind: string, name: string) =>
    (await call("POST", "/v1/actors", admin, { kind, name })).json as {
      actor: { id: string }
      token: string
    }
  async function project(slug: string, members: string[] = []): Promise<string> {
    const id = (await call("POST", "/v1/projects", owner.token, { slug, name: slug })).json.project
      .id
    for (const m of members) {
      await call("PUT", `/v1/projects/${id}/members/${m}`, owner.token, { role: "member" })
    }
    return id
  }
  /** Stored events of a project whose type starts with `prefix`, oldest first. */
  async function events(projectId: string, prefix: string) {
    const rows = (await sql`
      SELECT envelope FROM event_log
      WHERE project_id = ${projectId} AND type LIKE ${`${prefix}%`} ORDER BY seq`) as {
      envelope: any
    }[]
    return rows.map((r) => (typeof r.envelope === "string" ? JSON.parse(r.envelope) : r.envelope))
  }
  const worker = (token: string, handlers: Record<string, (ctx: any) => Promise<any>> = {}) =>
    new Worker({
      url: `${base.replace("http", "ws")}/v1/worker/connect`,
      token,
      labels: ["linux"],
      slots: 3,
      reconnectMs: 50,
      handlers,
    })

  beforeAll(async () => {
    console.log = () => {}
    sql = new SQL(DB_URL!)
    await resetDatabase(sql)
    await ensureBootstrapAdmin(sql, hashToken(admin))
    server = startServer({ sql, host: "127.0.0.1", port: 0 })
    base = `http://127.0.0.1:${server.port}`
    owner = await actor("human", "activity-owner")
  })

  afterAll(async () => {
    await server[Symbol.asyncDispose]()
    await sql.close()
    console.log = realLog
  })

  describe("worker connections", () => {
    test("connecting and leaving are recorded in every project of the worker, and no other", async () => {
      const w = await actor("worker", "act-w1")
      const [a, b] = [await project("act-a", [w.actor.id]), await project("act-b", [w.actor.id])]
      const other = await project("act-other")
      const client = worker(w.token)
      await client.start()
      await until(async () => (await events(a, "warren.worker.")).length === 1)
      await client[Symbol.asyncDispose]()
      await until(async () => (await events(a, "warren.worker.")).length === 2)

      for (const p of [a, b]) {
        const [up, down] = await events(p, "warren.worker.")
        expect(up).toMatchObject({
          type: "warren.worker.connected",
          actor: { id: w.actor.id, kind: "worker" },
          context: { workerId: w.actor.id },
          payload: { labels: ["linux"], slots: 3, replacedSessionId: null },
        })
        expect(down).toMatchObject({
          type: "warren.worker.disconnected",
          payload: { sessionId: up.payload.sessionId, reason: "closed by worker" },
        })
      }
      // One connection is one correlation across the projects it shows in.
      expect((await events(a, "warren.worker."))[0].correlationId).toBe(
        (await events(b, "warren.worker."))[0].correlationId,
      )
      expect(await events(other, "warren.worker.")).toHaveLength(0)
      // The API shows them to a member like any other event.
      const listed = await call("GET", `/v1/projects/${a}/events?after=0&limit=100`, owner.token)
      expect(listed.json.events.map((e: any) => e.envelope.type)).toContain(
        "warren.worker.connected",
      )
    })

    test("a connection that replaces another says so, and the old one records nothing more", async () => {
      const w = await actor("worker", "act-w2")
      const p = await project("act-replace", [w.actor.id])
      const first = worker(w.token)
      await first.start()
      await until(async () => (await events(p, "warren.worker.")).length === 1)
      const second = worker(w.token)
      await second.start()
      await until(async () => (await events(p, "warren.worker.")).length === 2)
      await first[Symbol.asyncDispose]()
      await Bun.sleep(300)
      const seen = await events(p, "warren.worker.")
      expect(seen.map((e) => e.type)).toEqual([
        "warren.worker.connected",
        "warren.worker.connected",
      ])
      expect(seen[1].payload.replacedSessionId).toBe(seen[0].payload.sessionId)
      await second[Symbol.asyncDispose]()
      await until(async () => (await events(p, "warren.worker.")).length === 3)
      expect((await events(p, "warren.worker."))[2].payload.sessionId).toBe(
        seen[1].payload.sessionId,
      )
    })

    test("a revoked credential is given as the reason", async () => {
      const w = await actor("worker", "act-w3")
      const p = await project("act-revoke", [w.actor.id])
      const client = worker(w.token)
      await client.start()
      await until(async () => (await events(p, "warren.worker.")).length === 1)
      const reissued = await call("POST", `/v1/actors/${w.actor.id}/tokens`, admin, {
        revokeOthers: true,
      })
      expect(reissued.json.revokedTokens).toBe(1)
      await until(async () => (await events(p, "warren.worker.")).length === 2)
      expect((await events(p, "warren.worker."))[1]).toMatchObject({
        type: "warren.worker.disconnected",
        payload: { reason: "credential revoked" },
      })
      await client[Symbol.asyncDispose]()
    })

    test("a socket that never said hello records nothing", async () => {
      const w = await actor("worker", "act-w4")
      const p = await project("act-silent", [w.actor.id])
      const ws = new WebSocket(`${base.replace("http", "ws")}/v1/worker/connect`, {
        headers: { authorization: `Bearer ${w.token}` },
        protocols: [WORKER_SUBPROTOCOL],
      } as unknown as string[])
      await new Promise((r) => ws.addEventListener("open", r))
      ws.close()
      await Bun.sleep(300)
      expect(await events(p, "warren.worker.")).toHaveLength(0)
    })
  })

  describe("pacing decisions", () => {
    async function provider(limits: Record<string, unknown> | null) {
      const id = `p-${Bun.randomUUIDv7().slice(-12)}`
      await call("PUT", `/v1/governor/providers/${id}`, admin, { name: id })
      if (limits !== null) {
        const r = await call(
          "PUT",
          `/v1/governor/providers/${id}/limits/${encodeURIComponent("*")}`,
          admin,
          {
            confidence: "manual_estimate",
            sourceNote: "test",
            ...limits,
          },
        )
        expect(r.status).toBe(200)
      }
      return id
    }

    test("go, wait and the end of a call are each recorded, once per time asked", async () => {
      const agent = await actor("agent", "act-agent")
      const p = await project("act-pacing", [agent.actor.id])
      const prov = await provider({ requestsPerMinute: 1 })
      const path = `/v1/governor/providers/${prov}/admissions`
      const ask = (id: string) =>
        call("POST", path, agent.token, {
          id,
          projectId: p,
          model: "m1",
          priority: "critical",
          estimatedInputTokens: 100,
          estimatedOutputTokens: 20,
        })
      const [first, second] = [Bun.randomUUIDv7(), Bun.randomUUIDv7()]
      expect((await ask(first)).status).toBe(200)
      // Asking again for the same call is the same answer, not a new decision.
      expect((await ask(first)).status).toBe(200)
      const waits = [await ask(second), await ask(second)]
      expect(waits.map((w) => w.status)).toEqual([429, 429])
      const done = await call("POST", `${path}/${first}`, agent.token, {
        outcome: "rate_limited",
        inputTokens: 90,
        outputTokens: 15,
        retryAfterMs: 4000,
      })
      expect(done.json).toEqual({ cooldownMs: 4000 })
      await call("POST", `${path}/${first}`, agent.token, { outcome: "ok" })

      const seen = await events(p, "warren.admission.")
      expect(seen.map((e) => e.type)).toEqual([
        "warren.admission.admitted",
        "warren.admission.deferred",
        "warren.admission.deferred",
        "warren.admission.finished",
      ])
      expect(seen[0]).toMatchObject({
        actor: { id: agent.actor.id, kind: "agent" },
        payload: {
          admissionId: first,
          provider: prov,
          model: "m1",
          priority: "critical",
          estimatedInputTokens: 100,
          estimatedOutputTokens: 20,
          limited: true,
        },
      })
      expect(seen[1].payload).toMatchObject({
        admissionId: second,
        reason: "requests_per_minute",
        retryAfterMs: waits[0]!.json.retryAfterMs,
      })
      expect(seen[2].payload.retryAfterMs).toBe(waits[1]!.json.retryAfterMs)
      expect(seen[3].payload).toEqual({
        admissionId: first,
        provider: prov,
        model: "m1",
        outcome: "rate_limited",
        inputTokens: 90,
        outputTokens: 15,
        cooldownMs: 4000,
      })
    })

    test("a provider without limits is recorded as not paced; a refused request records nothing", async () => {
      const agent = await actor("agent", "act-agent2")
      const outsider = await actor("agent", "act-outsider")
      const p = await project("act-unlimited", [agent.actor.id])
      const prov = await provider(null)
      const body = () => ({ id: Bun.randomUUIDv7(), projectId: p, model: "m1" })
      const path = `/v1/governor/providers/${prov}/admissions`
      expect((await call("POST", path, outsider.token, body())).status).toBe(403)
      expect((await call("POST", path, agent.token, { ...body(), id: "nope" })).status).toBe(422)
      expect((await call("POST", path, agent.token, body())).json).toEqual({
        admitted: true,
        limited: false,
      })
      const seen = await events(p, "warren.admission.")
      expect(seen).toHaveLength(1)
      expect(seen[0].payload.limited).toBe(false)
      expect(seen[0].context).toEqual({})
    })

    test("a call made from a task is linked to that task and its lease", async () => {
      const w = await actor("worker", "act-w5")
      const p = await project("act-linked", [w.actor.id])
      const prov = await provider(null)
      const admissionId = Bun.randomUUIDv7()
      const path = `/v1/governor/providers/${prov}/admissions`
      const client = worker(w.token, {
        think: async (ctx: any) => {
          const as = reveal(ctx.credential) as string
          await call("POST", path, as, { id: admissionId, projectId: p, model: "m1" })
          await call("POST", `${path}/${admissionId}`, as, {
            outcome: "ok",
            inputTokens: 5,
            outputTokens: 1,
          })
          return {}
        },
      })
      await client.start()
      const task = (await call("POST", `/v1/projects/${p}/tasks`, owner.token, { kind: "think" }))
        .json.task
      await until(async () => (await events(p, "warren.task.succeeded")).length === 1)
      await client[Symbol.asyncDispose]()
      const leased = (await events(p, "warren.task.leased"))[0]
      const seen = await events(p, "warren.admission.")
      expect(seen.map((e) => e.type)).toEqual([
        "warren.admission.admitted",
        "warren.admission.finished",
      ])
      for (const e of seen) {
        expect(e.context).toEqual({ taskId: task.id, leaseId: leased.context.leaseId })
        expect(e.actor).toEqual({ id: w.actor.id, kind: "worker" })
      }
    })
  })
})
