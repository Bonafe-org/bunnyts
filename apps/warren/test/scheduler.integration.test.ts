/** Provider-aware admission against a real PostgreSQL. Skipped without WARREN_TEST_DATABASE_URL. */
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { SQL } from "bun"
import { generateToken, hashToken } from "../src/auth.ts"
import { ensureBootstrapAdmin } from "../src/bootstrap.ts"
import { pruneAdmissions } from "../src/governor/scheduler.ts"
import { createApp } from "../src/http/app.ts"
import { resetDatabase } from "./helpers.ts"

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]

describe.skipIf(DB_URL === undefined)("resource governor: scheduling", () => {
  let sql: SQL
  let app: (req: Request) => Promise<Response>
  let agent: { id: string; token: string }
  let projectId: string
  const admin = generateToken()
  const realLog = console.log

  async function call(method: string, path: string, token: string, body?: unknown) {
    const res = await app(
      new Request(`http://w${path}`, {
        method,
        headers: { authorization: `Bearer ${token}` },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      }),
    )
    return {
      status: res.status,
      json: (await res.json()) as any,
      retryAfter: res.headers.get("retry-after"),
    }
  }

  /** A fresh provider with the given limits, and helpers to ask and finish. */
  async function provider(limits: Record<string, unknown> | null, model = "*") {
    const id = `p-${Bun.randomUUIDv7().slice(-12)}`
    await call("PUT", `/v1/governor/providers/${id}`, admin, { name: id })
    if (limits !== null) {
      const r = await call(
        "PUT",
        `/v1/governor/providers/${id}/limits/${encodeURIComponent(model)}`,
        admin,
        {
          confidence: "manual_estimate",
          sourceNote: "test",
          ...limits,
        },
      )
      expect(r.status).toBe(200)
    }
    return {
      id,
      ask: (body: Record<string, unknown> = {}, token = agent.token) =>
        call("POST", `/v1/governor/providers/${id}/admissions`, token, {
          id: Bun.randomUUIDv7(),
          projectId,
          model: "m1",
          ...body,
        }),
      finish: (aid: string, body: Record<string, unknown>, token = agent.token) =>
        call("POST", `/v1/governor/providers/${id}/admissions/${aid}`, token, body),
      capacity: async () =>
        (await call("GET", `/v1/governor/providers/${id}/limits`, agent.token)).json.limits,
    }
  }

  beforeAll(async () => {
    console.log = () => {}
    sql = new SQL(DB_URL!)
    await resetDatabase(sql)
    await ensureBootstrapAdmin(sql, hashToken(admin))
    app = createApp({ sql })
    const a = await call("POST", "/v1/actors", admin, { kind: "agent", name: "sched-agent" })
    agent = { id: a.json.actor.id, token: a.json.token }
    const p = await call("POST", "/v1/projects", agent.token, { slug: "sched", name: "S" })
    projectId = p.json.project.id
  })

  afterAll(async () => {
    await sql?.close()
    console.log = realLog
  })

  test("a provider with no known limits is not limited, and says so", async () => {
    const p = await provider(null)
    const r = await p.ask()
    expect([r.status, r.json]).toEqual([200, { admitted: true, limited: false }])
  })

  test("only admins set limits; unknown providers and empty limits are refused", async () => {
    const p = await provider(null)
    const body = { requestsPerMinute: 5, confidence: "observed", sourceNote: "x" }
    expect(
      (await call("PUT", `/v1/governor/providers/${p.id}/limits/*`, agent.token, body)).status,
    ).toBe(403)
    expect((await call("PUT", "/v1/governor/providers/nope/limits/*", admin, body)).status).toBe(
      422,
    )
    const empty = { confidence: "observed", sourceNote: "x" }
    expect(
      (await call("PUT", `/v1/governor/providers/${p.id}/limits/*`, admin, empty)).status,
    ).toBe(422)
    const noSource = { requestsPerMinute: 5 }
    expect(
      (await call("PUT", `/v1/governor/providers/${p.id}/limits/*`, admin, noSource)).status,
    ).toBe(422)
  })

  test("requests per minute: admits up to the limit, then says how long to wait", async () => {
    const p = await provider({ requestsPerMinute: 5 })
    for (let i = 0; i < 5; i++) expect((await p.ask({ priority: "critical" })).status).toBe(200)
    const denied = await p.ask({ priority: "critical" })
    expect(denied.status).toBe(429)
    expect(denied.json).toMatchObject({ admitted: false, reason: "requests_per_minute" })
    expect(denied.json.retryAfterMs).toBeGreaterThan(50_000)
    expect(denied.json.retryAfterMs).toBeLessThanOrEqual(75_000)
    expect(Number(denied.retryAfter)).toBeGreaterThan(0)
    const [c] = await p.capacity()
    expect(c).toMatchObject({ requests: 5, inFlight: 5, confidence: "manual_estimate" })
  })

  test("100 concurrent requests never pass the limit", async () => {
    const p = await provider({ requestsPerMinute: 20 })
    const results = await Promise.all(
      Array.from({ length: 100 }, () => p.ask({ priority: "critical" })),
    )
    expect(results.filter((r) => r.status === 200)).toHaveLength(20)
    expect(results.filter((r) => r.status === 429)).toHaveLength(80)
  })

  test("the window slides: capacity returns when old admissions age out", async () => {
    const p = await provider({ requestsPerMinute: 2 })
    await p.ask({ priority: "critical" })
    await p.ask({ priority: "critical" })
    expect((await p.ask({ priority: "critical" })).status).toBe(429)
    await sql`UPDATE admission SET admitted_at = now() - interval '61 seconds', finished_at = now()
              WHERE provider_id = ${p.id}`
    expect((await p.ask({ priority: "critical" })).status).toBe(200)
  })

  test("lower priorities stop earlier, leaving room for higher ones", async () => {
    const p = await provider({ requestsPerMinute: 20 })
    const fill = async (priority: string) => {
      let admitted = 0
      while ((await p.ask({ priority })).status === 200) admitted++
      return admitted
    }
    // Shares of 20: background 50 %, low 70 %, normal 85 %, high 95 %, critical 100 %.
    expect(await fill("background")).toBe(10)
    expect(await fill("low")).toBe(4)
    expect(await fill("normal")).toBe(3)
    expect(await fill("high")).toBe(2)
    expect(await fill("critical")).toBe(1)
  })

  test("token limits use estimates first and the real numbers once the call finishes", async () => {
    const p = await provider({ inputTokensPerMinute: 1000, outputTokensPerMinute: 500 })
    const id = Bun.randomUUIDv7()
    expect((await p.ask({ id, priority: "critical", estimatedInputTokens: 900 })).status).toBe(200)
    const denied = await p.ask({ priority: "critical", estimatedInputTokens: 200 })
    expect(denied.json.reason).toBe("input_tokens_per_minute")
    // It turned out much smaller, so the room comes back.
    await p.finish(id, { outcome: "ok", inputTokens: 100, outputTokens: 450 })
    expect((await p.ask({ priority: "critical", estimatedInputTokens: 200 })).status).toBe(200)
    const out = await p.ask({ priority: "critical", estimatedOutputTokens: 100 })
    expect(out.json.reason).toBe("output_tokens_per_minute")
  })

  test("concurrency counts calls in flight, and an abandoned call stops counting when it expires", async () => {
    const p = await provider({ maxConcurrent: 2 })
    const a = Bun.randomUUIDv7()
    await p.ask({ id: a, priority: "critical" })
    await p.ask({ priority: "critical" })
    const denied = await p.ask({ priority: "critical" })
    expect(denied.json).toMatchObject({ reason: "max_concurrent" })
    expect(denied.json.retryAfterMs).toBeLessThan(1000)
    await p.finish(a, { outcome: "ok" })
    expect((await p.ask({ priority: "critical" })).status).toBe(200)
    await sql`UPDATE admission SET expires_at = now() - interval '1 second'
              WHERE provider_id = ${p.id} AND finished_at IS NULL`
    expect((await p.ask({ priority: "critical" })).status).toBe(200)
  })

  test("a provider rate limit closes the gate for everyone for the time the provider asked", async () => {
    const p = await provider({ requestsPerMinute: 1000 })
    const id = Bun.randomUUIDv7()
    await p.ask({ id })
    const f = await p.finish(id, { outcome: "rate_limited", retryAfterMs: 7000 })
    expect(f.json.cooldownMs).toBe(7000)
    const denied = await p.ask({ priority: "critical" })
    expect(denied.json).toMatchObject({ admitted: false, reason: "provider_cooldown" })
    expect(denied.json.retryAfterMs).toBeGreaterThan(6000)
    expect(denied.json.retryAfterMs).toBeLessThanOrEqual(8750)
    await sql`UPDATE provider_limit SET cooldown_until = now() - interval '1 second' WHERE provider_id = ${p.id}`
    expect((await p.ask()).status).toBe(200)
  })

  test("without a Retry-After the wait doubles on each consecutive rate limit and resets on success", async () => {
    const p = await provider({ requestsPerMinute: 1000 })
    const hit = async (outcome: string) => {
      await sql`UPDATE provider_limit SET cooldown_until = NULL WHERE provider_id = ${p.id}`
      const id = Bun.randomUUIDv7()
      await p.ask({ id })
      return (await p.finish(id, { outcome })).json.cooldownMs
    }
    expect([
      await hit("rate_limited"),
      await hit("rate_limited"),
      await hit("rate_limited"),
    ]).toEqual([1000, 2000, 4000])
    expect(await hit("ok")).toBe(0)
    expect(await hit("rate_limited")).toBe(1000)
  })

  test("waiting callers are told different times, so they do not return together", async () => {
    const p = await provider({ requestsPerMinute: 1 })
    await p.ask({ priority: "critical" })
    const waits = await Promise.all(
      Array.from({ length: 20 }, async () => (await p.ask()).json.retryAfterMs),
    )
    expect(new Set(waits).size).toBeGreaterThan(10)
  })

  test("a model's own limits take precedence over the provider-wide ones", async () => {
    const p = await provider({ requestsPerMinute: 100 })
    await call("PUT", `/v1/governor/providers/${p.id}/limits/small`, admin, {
      requestsPerMinute: 1,
      confidence: "provider_documented",
      sourceNote: "test",
    })
    expect((await p.ask({ model: "small", priority: "critical" })).status).toBe(200)
    expect((await p.ask({ model: "small", priority: "critical" })).status).toBe(429)
    expect((await p.ask({ model: "other", priority: "critical" })).status).toBe(200)
  })

  test("asking twice with one id admits once; finishing twice is harmless", async () => {
    const p = await provider({ requestsPerMinute: 2 })
    const id = Bun.randomUUIDv7()
    for (let i = 0; i < 5; i++) expect((await p.ask({ id, priority: "critical" })).status).toBe(200)
    expect((await p.capacity())[0].requests).toBe(1)
    await p.finish(id, { outcome: "rate_limited", retryAfterMs: 1 })
    expect(
      (await p.finish(id, { outcome: "rate_limited", retryAfterMs: 60_000 })).json.cooldownMs,
    ).toBe(0)
  })

  test("only project writers are admitted, and only the caller can finish its call", async () => {
    const p = await provider({ requestsPerMinute: 10 })
    const other = (
      await call("POST", "/v1/actors", admin, {
        kind: "agent",
        name: `o-${Bun.randomUUIDv7().slice(-8)}`,
      })
    ).json
    expect((await p.ask({}, other.token)).status).toBe(403)
    const id = Bun.randomUUIDv7()
    await p.ask({ id })
    expect((await p.finish(id, { outcome: "ok" }, other.token)).status).toBe(403)
    expect((await p.finish(Bun.randomUUIDv7(), { outcome: "ok" })).status).toBe(404)
  })

  test("pruning removes only admissions that no longer matter", async () => {
    const p = await provider({ requestsPerMinute: 10 })
    const old = Bun.randomUUIDv7()
    await p.ask({ id: old })
    await p.finish(old, { outcome: "ok" })
    await p.ask()
    await sql`UPDATE admission SET admitted_at = now() - interval '11 minutes' WHERE id = ${old}`
    await pruneAdmissions(sql)
    const left = (await sql`SELECT id FROM admission WHERE provider_id = ${p.id}`) as {
      id: string
    }[]
    expect(left).toHaveLength(1)
    expect(left[0]!.id).not.toBe(old)
  })
})
