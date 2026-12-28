/** Budgets and reservations against a real PostgreSQL. Skipped without WARREN_TEST_DATABASE_URL. */
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { SQL } from "bun"
import { generateToken, hashToken } from "../src/auth.ts"
import { ensureBootstrapAdmin } from "../src/bootstrap.ts"
import { startServer, type WarrenServer } from "../src/http/server.ts"
import { Worker } from "../src/workers/client.ts"
import { resetDatabase, until } from "./helpers.ts"

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]

describe.skipIf(DB_URL === undefined)("resource governor: protection", () => {
  let sql: SQL
  let server: WarrenServer
  let base: string
  const admin = generateToken()
  const realLog = console.log

  async function call(method: string, path: string, token: string, body?: unknown) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}` },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    return { status: res.status, json: (await res.json()) as any }
  }

  async function actor(kind: string) {
    const r = await call("POST", "/v1/actors", admin, {
      kind,
      name: `${kind}-${Bun.randomUUIDv7().slice(-12)}`,
    })
    return { id: r.json.actor.id as string, token: r.json.token as string }
  }

  /** A project with an owner and one agent member. */
  async function project() {
    const owner = await actor("human")
    const agent = await actor("agent")
    const p = await call("POST", "/v1/projects", owner.token, {
      slug: `b-${Bun.randomUUIDv7().slice(-12)}`,
      name: "B",
    })
    const id: string = p.json.project.id
    await call("PUT", `/v1/projects/${id}/members/${agent.id}`, owner.token, { role: "member" })
    const path = `/v1/projects/${id}`
    return {
      id,
      owner,
      agent,
      budget: (body: Record<string, unknown>, bid = Bun.randomUUIDv7()) =>
        call("PUT", `${path}/budgets/${bid}`, owner.token, {
          scope: "project",
          window: "total",
          metric: "cost",
          currency: "USD",
          hardLimit: 10_000,
          ...body,
        }),
      budgets: async () => (await call("GET", `${path}/budgets`, owner.token)).json.budgets,
      reserve: (body: Record<string, unknown> = {}, token = agent.token) =>
        call("POST", `${path}/reservations`, token, {
          id: Bun.randomUUIDv7(),
          maxCostMicros: 1000,
          currency: "USD",
          ...body,
        }),
      settle: (rid: string, token = agent.token) =>
        call("POST", `${path}/reservations/${rid}/settle`, token),
      release: (rid: string, token = agent.token) =>
        call("POST", `${path}/reservations/${rid}/release`, token),
      usage: (body: Record<string, unknown>, token = agent.token) =>
        call("POST", `${path}/usage`, token, {
          id: Bun.randomUUIDv7(),
          provider: "acme",
          model: "acme-large",
          inputTokens: 100_000,
          outputTokens: 0,
          source: "provider_reported",
          ...body,
        }),
      task: async () =>
        (await call("POST", `${path}/tasks`, owner.token, { kind: "work" })).json.task.id as string,
    }
  }

  beforeAll(async () => {
    console.log = () => {}
    sql = new SQL(DB_URL!)
    await resetDatabase(sql)
    await ensureBootstrapAdmin(sql, hashToken(admin))
    server = startServer({
      sql,
      host: "127.0.0.1",
      port: 0,
      hub: { heartbeatMs: 100, leaseTtlMs: 2000, sweepMs: 100 },
    })
    base = `http://127.0.0.1:${server.port}`
    // Invented prices: 1 USD per million input tokens, so 100 000 tokens cost 100 000 micros.
    await call("PUT", "/v1/governor/providers/acme", admin, { name: "Acme" })
    await call("PUT", "/v1/governor/providers/acme/models/acme-large", admin)
    await call("PUT", "/v1/governor/catalogs/1", admin, {
      effectiveFrom: "2020-01-01T00:00:00Z",
      currency: "USD",
      sourceNote: "test fixture",
      prices: [
        {
          provider: "acme",
          model: "acme-large",
          inputMicrosPerMTok: 1_000_000,
          outputMicrosPerMTok: 1_000_000,
        },
      ],
    })
  })

  afterAll(async () => {
    await server?.[Symbol.asyncDispose]()
    await sql?.close()
    console.log = realLog
  })

  describe("budgets", () => {
    test("only owners set budgets; setting the same one twice emits one event", async () => {
      const p = await project()
      const bid = Bun.randomUUIDv7()
      const body = {
        scope: "project",
        window: "month",
        metric: "cost",
        currency: "USD",
        hardLimit: 5,
      }
      expect(
        (await call("PUT", `/v1/projects/${p.id}/budgets/${bid}`, p.agent.token, body)).status,
      ).toBe(403)
      expect((await p.budget(body, bid)).status).toBe(200)
      expect((await p.budget(body, bid)).status).toBe(200)
      const events = await call("GET", `/v1/projects/${p.id}/events?limit=500`, p.owner.token)
      expect(
        events.json.events.filter((e: any) => e.envelope.type === "warren.budget.set"),
      ).toHaveLength(1)
    })

    test("rejects inconsistent definitions and a second budget for the same target", async () => {
      const p = await project()
      expect((await p.budget({ metric: "tokens" })).status).toBe(422) // currency on a token budget
      expect((await p.budget({ scope: "agent" })).status).toBe(422) // no scopeRef
      expect((await p.budget({ softLimit: 20_000 })).status).toBe(422) // soft above hard
      expect((await p.budget({ scope: "agent", scopeRef: Bun.randomUUIDv7() })).status).toBe(422)
      expect((await p.budget({})).status).toBe(200)
      expect((await p.budget({})).status).toBe(409)
    })
  })

  describe("reservations", () => {
    test("with no budget, a reservation is granted and nothing is limited", async () => {
      const p = await project()
      const r = await p.reserve({ maxCostMicros: 999_999_999 })
      expect(r.status).toBe(201)
      expect(r.json.reservation.state).toBe("held")
    })

    test("a reservation that would cross the hard limit is refused, with the reason", async () => {
      const p = await project()
      await p.budget({ hardLimit: 2500 })
      expect((await p.reserve()).status).toBe(201)
      expect((await p.reserve()).status).toBe(201)
      const third = await p.reserve()
      expect(third.status).toBe(409)
      expect(third.json.denials).toEqual([
        expect.objectContaining({
          reason: "would_exceed_hard_limit",
          requested: 1000,
          remaining: 500,
        }),
      ])
      const [b] = await p.budgets()
      expect(b).toMatchObject({ used: 0, reserved: 2000, remaining: 500 })
    })

    test("50 concurrent agents cannot reserve past the limit", async () => {
      const p = await project()
      await p.budget({ hardLimit: 10_000 })
      const results = await Promise.all(
        Array.from({ length: 50 }, () => p.reserve({ maxCostMicros: 1000 })),
      )
      expect(results.filter((r) => r.status === 201)).toHaveLength(10)
      expect(results.filter((r) => r.status === 409)).toHaveLength(40)
      const [b] = await p.budgets()
      expect(b).toMatchObject({ reserved: 10_000, remaining: 0 })
    })

    test("asking again with the same id returns the same reservation without reserving twice", async () => {
      const p = await project()
      await p.budget({ hardLimit: 1500 })
      const id = Bun.randomUUIDv7()
      const first = await p.reserve({ id })
      const second = await p.reserve({ id })
      expect([first.status, second.status]).toEqual([201, 201])
      expect((await p.budgets())[0].reserved).toBe(1000)
    })

    test("settling releases what was not spent; releasing frees everything", async () => {
      const p = await project()
      await p.budget({ hardLimit: 1000 })
      const r = await p.reserve({ maxCostMicros: 1000 })
      const rid = r.json.reservation.id
      await p.usage({ reservationId: rid, inputTokens: 300 }) // 300 micros
      expect((await p.budgets())[0]).toMatchObject({ used: 0, reserved: 1000, remaining: 0 })
      const settled = await p.settle(rid)
      expect(settled.json).toMatchObject({
        reservation: { state: "settled" },
        actualCostMicros: { USD: 300 },
        actualTokens: 300,
      })
      expect((await p.budgets())[0]).toMatchObject({ used: 300, reserved: 0, remaining: 700 })
      expect((await p.settle(rid)).json.reservation.state).toBe("settled") // repeat is a no-op

      const other = await p.reserve({ maxCostMicros: 700 })
      expect(other.status).toBe(201)
      await p.release(other.json.reservation.id)
      expect((await p.budgets())[0]).toMatchObject({ used: 300, reserved: 0, remaining: 700 })
    })

    test("spending more than was reserved is recorded in full and counts in full", async () => {
      const p = await project()
      await p.budget({ hardLimit: 5000 })
      const r = await p.reserve({ maxCostMicros: 1000 })
      const u = await p.usage({ reservationId: r.json.reservation.id, inputTokens: 3000 })
      expect(u.status).toBe(201)
      expect((await p.budgets())[0]).toMatchObject({ reserved: 3000, remaining: 2000 })
    })

    test("an expired reservation stops holding capacity", async () => {
      const p = await project()
      await p.budget({ hardLimit: 1000 })
      const r = await p.reserve({ maxCostMicros: 1000 })
      expect((await p.reserve()).status).toBe(409)
      await sql`UPDATE reservation SET expires_at = now() - interval '1 second' WHERE id = ${r.json.reservation.id}`
      expect((await p.reserve()).status).toBe(201)
    })

    test("usage recorded without any reservation still counts against the budget", async () => {
      const p = await project()
      await p.budget({ hardLimit: 1000 })
      await p.usage({ inputTokens: 800 })
      expect((await p.budgets())[0]).toMatchObject({ used: 800, remaining: 200 })
      expect((await p.reserve({ maxCostMicros: 300 })).status).toBe(409)
      expect((await p.reserve({ maxCostMicros: 200 })).status).toBe(201)
    })

    test("unpriced usage is flagged on a cost budget instead of silently ignored", async () => {
      const p = await project()
      await p.budget({ hardLimit: 1000 })
      await p.usage({ model: "unknown-model" })
      expect((await p.budgets())[0]).toMatchObject({ used: 0, unpricedRequests: 1 })
    })

    test("agent, task and project budgets all have to allow it", async () => {
      const p = await project()
      const other = await actor("agent")
      await call("PUT", `/v1/projects/${p.id}/members/${other.id}`, p.owner.token, {
        role: "member",
      })
      await p.budget({ hardLimit: 10_000 })
      await p.budget({ scope: "agent", scopeRef: p.agent.id, hardLimit: 1500 })
      expect((await p.reserve()).status).toBe(201)
      const denied = await p.reserve()
      expect(denied.status).toBe(409)
      expect(denied.json.denials).toEqual([
        expect.objectContaining({ scope: "agent", remaining: 500 }),
      ])
      // The other agent has no budget of its own and is limited only by the project's.
      expect((await p.reserve({ maxCostMicros: 9000 }, other.token)).status).toBe(201)
      expect((await p.reserve({ maxCostMicros: 1 }, other.token)).status).toBe(409)
    })

    test("a token budget refuses a reservation that does not state its tokens", async () => {
      const p = await project()
      await p.budget({ metric: "tokens", currency: undefined, hardLimit: 5000 })
      const noTokens = await p.reserve()
      expect(noTokens.status).toBe(409)
      expect(noTokens.json.denials[0]).toMatchObject({
        metric: "tokens",
        reason: "amount_not_stated",
      })
      expect((await p.reserve({ maxTokens: 5000 })).status).toBe(201)
      expect((await p.reserve({ maxTokens: 1 })).status).toBe(409)
    })

    test("a soft limit lets the reservation through and says so", async () => {
      const p = await project()
      const b = await p.budget({ hardLimit: 5000, softLimit: 1500 })
      expect((await p.reserve()).json.softLimitsCrossed).toEqual([])
      expect((await p.reserve()).json.softLimitsCrossed).toEqual([b.json.budget.id])
    })

    test("readers cannot reserve; usage cannot use someone else's reservation", async () => {
      const p = await project()
      const reader = await actor("agent")
      const other = await actor("agent")
      await call("PUT", `/v1/projects/${p.id}/members/${reader.id}`, p.owner.token, {
        role: "reader",
      })
      await call("PUT", `/v1/projects/${p.id}/members/${other.id}`, p.owner.token, {
        role: "member",
      })
      expect((await p.reserve({}, reader.token)).status).toBe(403)
      const r = await p.reserve()
      expect((await p.usage({ reservationId: r.json.reservation.id }, other.token)).status).toBe(
        422,
      )
      expect((await p.settle(r.json.reservation.id, other.token)).status).toBe(403)
    })
  })

  test("a running task that uses up its own budget is told to stop", async () => {
    const p = await project()
    const w = await actor("worker")
    await call("PUT", `/v1/projects/${p.id}/members/${w.id}`, p.owner.token, { role: "member" })
    let aborted = false
    await using worker = new Worker({
      url: `${base.replace("http", "ws")}/v1/worker/connect`,
      token: w.token,
      handlers: {
        work: ({ signal }) =>
          new Promise((_, reject) =>
            signal.addEventListener("abort", () => {
              aborted = true
              reject(new Error("stopped"))
            }),
          ),
      },
    })
    await worker.start()
    const taskId = await p.task()
    await p.budget({ scope: "task", scopeRef: taskId, hardLimit: 500 })
    const state = async () =>
      (await call("GET", `/v1/projects/${p.id}/tasks/${taskId}`, p.owner.token)).json.task.state
    await until(async () => (await state()) === "running")

    const under = await p.usage({ taskId, inputTokens: 400 })
    expect(under.json.taskStoppedByBudgets).toEqual([])
    expect(await state()).toBe("running")
    const over = await p.usage({ taskId, inputTokens: 200 })
    expect(over.json.taskStoppedByBudgets).toHaveLength(1)
    await until(async () => (await state()) === "cancelled")
    expect(aborted).toBe(true)
    const events = await call("GET", `/v1/projects/${p.id}/events?limit=500`, p.owner.token)
    const request = events.json.events.find(
      (e: any) => e.envelope.type === "warren.task.cancel_requested",
    )
    expect(request.envelope.payload).toMatchObject({ reason: "task_budget_exhausted" })
    expect(request.envelope.actor.id).toBe("00000000-0000-7000-8000-000000000001")
  })
})
