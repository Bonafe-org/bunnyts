/** Usage ledger against a real PostgreSQL. Skipped unless WARREN_TEST_DATABASE_URL is set. */
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { SQL } from "bun"
import { generateToken, hashToken } from "../src/auth.ts"
import { ensureBootstrapAdmin } from "../src/bootstrap.ts"
import type { Envelope } from "../src/domain/envelope.ts"
import { createApp } from "../src/http/app.ts"
import { resetDatabase } from "./helpers.ts"

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]

describe.skipIf(DB_URL === undefined)("resource governor: visibility", () => {
  let sql: SQL
  let app: (req: Request) => Promise<Response>
  const admin = generateToken()
  const realLog = console.log
  const FROM = "2026-01-01T00:00:00Z"
  const TO = "2027-01-01T00:00:00Z"

  async function call(method: string, path: string, token: string | null, body?: unknown) {
    const res = await app(
      new Request(`http://w${path}`, {
        method,
        headers: token === null ? {} : { authorization: `Bearer ${token}` },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      }),
    )
    return { status: res.status, json: (await res.json()) as any }
  }

  async function actor(kind: string) {
    const r = await call("POST", "/v1/actors", admin, {
      kind,
      name: `${kind}-${Bun.randomUUIDv7().slice(-12)}`,
    })
    return { id: r.json.actor.id as string, token: r.json.token as string }
  }

  async function project() {
    const agent = await actor("agent")
    const p = await call("POST", "/v1/projects", agent.token, {
      slug: `g-${Bun.randomUUIDv7().slice(-12)}`,
      name: "G",
    })
    const id: string = p.json.project.id
    const usage = (body: Record<string, unknown>, token = agent.token) =>
      call("POST", `/v1/projects/${id}/usage`, token, {
        id: Bun.randomUUIDv7(),
        provider: "acme",
        model: "acme-large",
        inputTokens: 1000,
        outputTokens: 500,
        source: "provider_reported",
        occurredAt: "2026-06-15T12:00:00Z",
        ...body,
      })
    const summary = async (groupBy = "model") =>
      (
        await call(
          "GET",
          `/v1/projects/${id}/usage/summary?from=${FROM}&to=${TO}&groupBy=${groupBy}`,
          agent.token,
        )
      ).json.buckets
    return { id, agent, usage, summary }
  }

  beforeAll(async () => {
    console.log = () => {}
    sql = new SQL(DB_URL!)
    await resetDatabase(sql)
    await ensureBootstrapAdmin(sql, hashToken(admin))
    app = createApp({ sql })
    // Invented provider and prices: nothing here is a real price list.
    await call("PUT", "/v1/governor/providers/acme", admin, { name: "Acme AI" })
    await call("PUT", "/v1/governor/providers/acme/models/acme-large", admin)
    await call("PUT", "/v1/governor/providers/acme/models/acme-small", admin)
    const catalog = (effectiveFrom: string, input: number) => ({
      effectiveFrom,
      currency: "USD",
      sourceNote: "test fixture",
      prices: [
        {
          provider: "acme",
          model: "acme-large",
          inputMicrosPerMTok: input,
          outputMicrosPerMTok: 15_000_000,
          cacheReadMicrosPerMTok: 300_000,
          cacheWriteMicrosPerMTok: 3_750_000,
        },
        {
          provider: "acme",
          model: "acme-small",
          inputMicrosPerMTok: 250_000,
          outputMicrosPerMTok: 1_250_000,
        },
      ],
    })
    expect(
      (
        await call(
          "PUT",
          "/v1/governor/catalogs/1",
          admin,
          catalog("2026-01-01T00:00:00Z", 3_000_000),
        )
      ).status,
    ).toBe(201)
    expect(
      (
        await call(
          "PUT",
          "/v1/governor/catalogs/2",
          admin,
          catalog("2026-07-01T00:00:00Z", 6_000_000),
        )
      ).status,
    ).toBe(201)
  })

  afterAll(async () => {
    await sql?.close()
    console.log = realLog
  })

  describe("registry and catalog", () => {
    test("only admins write; any actor reads", async () => {
      const a = await actor("agent")
      expect(
        (await call("PUT", "/v1/governor/providers/other", a.token, { name: "x" })).status,
      ).toBe(403)
      const list = await call("GET", "/v1/governor/providers", a.token)
      expect(list.json.providers).toEqual([
        { id: "acme", name: "Acme AI", models: ["acme-large", "acme-small"] },
      ])
      expect((await call("GET", "/v1/governor/providers", null)).status).toBe(401)
    })

    test("a catalog version is immutable: same content is a no-op, other content is refused", async () => {
      const body = {
        effectiveFrom: "2026-01-01T00:00:00Z",
        currency: "USD",
        sourceNote: "test fixture",
        prices: [
          {
            provider: "acme",
            model: "acme-small",
            inputMicrosPerMTok: 250_000,
            outputMicrosPerMTok: 1_250_000,
          },
          {
            provider: "acme",
            model: "acme-large",
            inputMicrosPerMTok: 3_000_000,
            outputMicrosPerMTok: 15_000_000,
            cacheReadMicrosPerMTok: 300_000,
            cacheWriteMicrosPerMTok: 3_750_000,
          },
        ],
      }
      const same = await call("PUT", "/v1/governor/catalogs/1", admin, body)
      expect([same.status, same.json.outcome]).toEqual([200, "unchanged"])
      body.prices[0]!.inputMicrosPerMTok = 1
      expect((await call("PUT", "/v1/governor/catalogs/1", admin, body)).status).toBe(409)
    })

    test("a catalog cannot price an unregistered model, and leaves nothing behind", async () => {
      const r = await call("PUT", "/v1/governor/catalogs/9", admin, {
        effectiveFrom: "2026-01-01T00:00:00Z",
        currency: "USD",
        sourceNote: "x",
        prices: [
          { provider: "acme", model: "ghost", inputMicrosPerMTok: 1, outputMicrosPerMTok: 1 },
        ],
      })
      expect(r.status).toBe(422)
      expect(await sql`SELECT 1 FROM price_catalog WHERE version = 9`).toHaveLength(0)
    })
  })

  describe("ledger", () => {
    test("records usage with the estimate and the catalog that produced it", async () => {
      const p = await project()
      const r = await p.usage({ cacheReadTokens: 2000, cacheWriteTokens: 100, reasoningTokens: 40 })
      expect(r.status).toBe(201)
      expect(r.json.usage).toMatchObject({
        provider: "acme",
        model: "acme-large",
        agentId: p.agent.id,
        source: "provider_reported",
        reasoningTokens: 40,
        estimatedCostMicros: "11475",
        currency: "USD",
        catalogVersion: 1,
      })
    })

    test("uses the catalog in force when the usage happened, not today's", async () => {
      const p = await project()
      const before = await p.usage({ occurredAt: "2026-06-30T23:59:59Z" })
      const after = await p.usage({ occurredAt: "2026-07-01T00:00:00Z" })
      expect([before.json.usage.catalogVersion, before.json.usage.estimatedCostMicros]).toEqual([
        1,
        "10500",
      ])
      expect([after.json.usage.catalogVersion, after.json.usage.estimatedCostMicros]).toEqual([
        2,
        "13500",
      ])
    })

    test("the same report twice is counted once", async () => {
      const p = await project()
      const id = Bun.randomUUIDv7()
      const first = await p.usage({ id })
      const second = await p.usage({ id, inputTokens: 999_999 })
      expect([first.status, second.status, second.json.outcome]).toEqual([201, 200, "duplicate"])
      const [bucket] = await p.summary()
      expect(bucket).toMatchObject({ requests: 1, inputTokens: 1000 })
    })

    test("the same provider request under two ids is counted once", async () => {
      const p = await project()
      const first = await p.usage({ requestId: `req_${p.id}` })
      const second = await p.usage({ requestId: `req_${p.id}` })
      expect([first.status, second.status, second.json.outcome]).toEqual([201, 200, "duplicate"])
      expect(second.json.usage.id).toBe(first.json.usage.id)
      expect((await p.summary())[0].requests).toBe(1)
    })

    test("50 concurrent reports of one invocation leave one record and one event", async () => {
      const p = await project()
      const id = Bun.randomUUIDv7()
      const results = await Promise.all(Array.from({ length: 50 }, () => p.usage({ id })))
      expect(results.filter((r) => r.status === 201)).toHaveLength(1)
      expect(results.filter((r) => r.status === 200)).toHaveLength(49)
      expect((await p.summary())[0].requests).toBe(1)
      const events = await call("GET", `/v1/projects/${p.id}/events?limit=500`, p.agent.token)
      const recorded = (events.json.events as { envelope: Envelope }[]).filter(
        (e) => e.envelope.type === "warren.usage.recorded",
      )
      expect(recorded).toHaveLength(1)
    })

    test("provider numbers replace an earlier estimate once; the reverse does not happen", async () => {
      const p = await project()
      const id = Bun.randomUUIDv7()
      await p.usage({ id, source: "estimated", inputTokens: 900, outputTokens: 400 })
      const real = await p.usage({
        id,
        source: "provider_reported",
        inputTokens: 1000,
        outputTokens: 500,
      })
      expect([real.status, real.json.outcome]).toEqual([200, "revised"])
      expect(real.json.usage).toMatchObject({
        source: "provider_reported",
        inputTokens: 1000,
        estimatedCostMicros: "10500",
      })
      const back = await p.usage({ id, source: "estimated", inputTokens: 1 })
      expect(back.json.outcome).toBe("duplicate")
      const again = await p.usage({ id, source: "provider_reported", inputTokens: 5 })
      expect(again.json.outcome).toBe("duplicate")
      const [bucket] = await p.summary()
      expect(bucket).toMatchObject({ requests: 1, inputTokens: 1000, estimatedUsageRequests: 0 })
      const events = await call("GET", `/v1/projects/${p.id}/events?limit=500`, p.agent.token)
      const types = (events.json.events as { envelope: Envelope }[])
        .map((e) => e.envelope.type)
        .filter((t) => t.startsWith("warren.usage."))
      expect(types).toEqual(["warren.usage.recorded", "warren.usage.revised"])
    })

    test("usage of an unknown model is kept, without a cost, and flagged", async () => {
      const p = await project()
      const r = await p.usage({ model: "brand-new-model" })
      expect(r.status).toBe(201)
      expect(r.json.usage).toMatchObject({
        estimatedCostMicros: null,
        currency: null,
        catalogVersion: null,
      })
      const [bucket] = await p.summary()
      expect(bucket).toMatchObject({ requests: 1, unpricedRequests: 1, estimatedCostMicros: {} })
    })

    test("cache tokens with no cache price give no estimate instead of a partial one", async () => {
      const p = await project()
      const r = await p.usage({ model: "acme-small", cacheReadTokens: 10 })
      expect(r.json.usage.estimatedCostMicros).toBeNull()
      const plain = await p.usage({ model: "acme-small" })
      expect(plain.json.usage.estimatedCostMicros).toBe("875")
    })

    test("raw provider usage is stored untouched", async () => {
      const p = await project()
      const providerUsage = { prompt_tokens: 3000, weird_new_counter: { nested: 7 } }
      const r = await p.usage({ providerUsage })
      const rows = await sql`SELECT provider_usage FROM usage_record WHERE id = ${r.json.usage.id}`
      const stored = rows[0]!.provider_usage
      expect(typeof stored === "string" ? JSON.parse(stored) : stored).toEqual(providerUsage)
    })

    test("the summary keeps token dimensions apart and groups by the asked dimension", async () => {
      const p = await project()
      const other = await actor("agent")
      await call("PUT", `/v1/projects/${p.id}/members/${other.id}`, p.agent.token, {
        role: "member",
      })
      await p.usage({ cacheReadTokens: 2000, reasoningTokens: 10 })
      await p.usage({ model: "acme-small", status: "failed" })
      await p.usage({ source: "estimated" }, other.token)
      const byModel = await p.summary("model")
      expect(byModel).toHaveLength(2)
      expect(byModel[0]).toMatchObject({
        key: { provider_id: "acme", model_id: "acme-large" },
        requests: 2,
        inputTokens: 2000,
        outputTokens: 1000,
        cacheReadTokens: 2000,
        cacheWriteTokens: 0,
        reasoningTokens: 10,
        estimatedCostMicros: { USD: "21600" },
        estimatedUsageRequests: 1,
      })
      expect(byModel[1]).toMatchObject({ requests: 1, failedRequests: 1, reasoningTokens: null })
      const byAgent = await p.summary("agent")
      expect(byAgent.map((b: any) => b.requests).sort()).toEqual([1, 2])
      const bad = await call(
        "GET",
        `/v1/projects/${p.id}/usage/summary?from=${FROM}&to=${TO}&groupBy=cost`,
        p.agent.token,
      )
      expect(bad.status).toBe(422)
    })
  })

  describe("authorization", () => {
    test("non-members cannot report or read; readers can read only", async () => {
      const p = await project()
      const outsider = await actor("agent")
      expect((await p.usage({}, outsider.token)).status).toBe(403)
      const reader = await actor("human")
      await call("PUT", `/v1/projects/${p.id}/members/${reader.id}`, p.agent.token, {
        role: "reader",
      })
      expect((await p.usage({}, reader.token)).status).toBe(403)
      const s = await call(
        "GET",
        `/v1/projects/${p.id}/usage/summary?from=${FROM}&to=${TO}`,
        reader.token,
      )
      expect(s.status).toBe(200)
    })

    test("an agent cannot attribute its usage to another actor; a service can", async () => {
      const p = await project()
      const victim = await actor("agent")
      const service = await actor("service")
      for (const a of [victim, service]) {
        await call("PUT", `/v1/projects/${p.id}/members/${a.id}`, p.agent.token, { role: "member" })
      }
      expect((await p.usage({ agentId: victim.id })).status).toBe(403)
      const onBehalf = await p.usage({ agentId: victim.id }, service.token)
      expect([onBehalf.status, onBehalf.json.usage.agentId]).toEqual([201, victim.id])
      const stranger = await actor("agent")
      expect((await p.usage({ agentId: stranger.id }, service.token)).status).toBe(422)
    })

    test("usage cannot reference a task from another project", async () => {
      const p = await project()
      const q = await project()
      const task = await call("POST", `/v1/projects/${q.id}/tasks`, q.agent.token, { kind: "echo" })
      expect((await p.usage({ taskId: task.json.task.id })).status).toBe(422)
      expect((await q.usage({ taskId: task.json.task.id })).status).toBe(201)
    })
  })
})
