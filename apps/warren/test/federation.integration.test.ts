/**
 * Budget federation (ADR 0020): a peer node defers its project's budgets to a home node.
 * Two real PostgreSQL databases, one per node; the peer reaches the home's HTTP app
 * in-process. Skipped without WARREN_TEST_DATABASE_URL.
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test"
import { SQL } from "bun"
import { generateToken, hashToken } from "../src/auth.ts"
import { ensureBootstrapAdmin } from "../src/bootstrap.ts"
import { forwardOnce, type Upstream } from "../src/governor/federation.ts"
import { createApp } from "../src/http/app.ts"
import { resetDatabase } from "./helpers.ts"

// Two databases are emptied first, which alone can take seconds on a busy machine.
setDefaultTimeout(60_000)

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]
// Named after the peer's own database, so two runs on one server do not share a home node.
const HOME_DB = `${new URL(DB_URL ?? "postgres://x/none_test").pathname.slice(1).replace(/_test$/, "")}_home_test`

type App = ReturnType<typeof createApp>

describe.skipIf(DB_URL === undefined)("budget federation between nodes", () => {
  let peerSql: SQL
  let homeSql: SQL
  let home: App
  let homeUp = true
  let homeCalls = 0
  const homeAdmin = generateToken()
  const peerAdmin = generateToken()
  const realLog = console.log

  async function call(app: App, method: string, path: string, token: string, body?: unknown) {
    const res = await app(
      new Request(`http://warren.test${path}`, {
        method,
        headers: { authorization: `Bearer ${token}` },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      }),
    )
    return { status: res.status, json: (await res.json()) as any }
  }

  async function actor(app: App, admin: string, kind: string) {
    const r = await call(app, "POST", "/v1/actors", admin, {
      kind,
      name: `${kind}-${Bun.randomUUIDv7().slice(-12)}`,
    })
    return { id: r.json.actor.id as string, token: r.json.token as string }
  }

  async function seedPrices(app: App, admin: string) {
    await call(app, "PUT", "/v1/governor/providers/acme", admin, { name: "Acme" })
    await call(app, "PUT", "/v1/governor/providers/acme/models/acme-large", admin)
    await call(app, "PUT", "/v1/governor/catalogs/1", admin, {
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
  }

  /** How the peer reaches the home: in-process, and switchable off. */
  const link = (token: string): Upstream => ({
    baseUrl: "http://home.test",
    token,
    fetch: async (url, init) => {
      homeCalls++
      if (!homeUp) throw new Error("connection refused")
      return home(new Request(url, init))
    },
  })

  /**
   * A project on the home node with a budget, and the same project on a peer node whose
   * service actor is a member at home.
   */
  async function pair(hardLimit = 10_000) {
    const homeOwner = await actor(home, homeAdmin, "human")
    const node = await actor(home, homeAdmin, "service")
    const hp = await call(home, "POST", "/v1/projects", homeOwner.token, {
      slug: `h-${Bun.randomUUIDv7().slice(-12)}`,
      name: "H",
    })
    const homeId: string = hp.json.project.id
    await call(home, "PUT", `/v1/projects/${homeId}/members/${node.id}`, homeOwner.token, {
      role: "member",
    })
    await call(
      home,
      "PUT",
      `/v1/projects/${homeId}/budgets/${Bun.randomUUIDv7()}`,
      homeOwner.token,
      {
        scope: "project",
        window: "total",
        metric: "cost",
        currency: "USD",
        hardLimit,
      },
    )
    const peerNode = await peer(homeId, node.token)
    const homeBudget = async () =>
      (await call(home, "GET", `/v1/projects/${homeId}/budgets`, homeOwner.token)).json.budgets[0]
    return { homeId, homeOwner, node, homeBudget, ...peerNode }
  }

  /** A peer node's app and project, federated to `homeId`. */
  async function peer(homeId: string, nodeToken: string) {
    const upstream = link(nodeToken)
    const app = createApp({ sql: peerSql, upstream })
    const owner = await actor(app, peerAdmin, "human")
    const agent = await actor(app, peerAdmin, "agent")
    const pp = await call(app, "POST", "/v1/projects", owner.token, {
      slug: `p-${Bun.randomUUIDv7().slice(-12)}`,
      name: "P",
    })
    const id: string = pp.json.project.id
    const path = `/v1/projects/${id}`
    await call(app, "PUT", `${path}/members/${agent.id}`, owner.token, { role: "member" })
    const attached = await call(app, "PUT", `${path}/upstream`, owner.token, { projectId: homeId })
    expect(attached.status).toBe(200)
    return {
      app,
      id,
      owner,
      agent,
      upstream,
      reserve: (body: Record<string, unknown> = {}) =>
        call(app, "POST", `${path}/reservations`, agent.token, {
          id: Bun.randomUUIDv7(),
          maxCostMicros: 1000,
          currency: "USD",
          ...body,
        }),
      settle: (rid: string) => call(app, "POST", `${path}/reservations/${rid}/settle`, agent.token),
      release: (rid: string) =>
        call(app, "POST", `${path}/reservations/${rid}/release`, agent.token),
      usage: (body: Record<string, unknown>) =>
        call(app, "POST", `${path}/usage`, agent.token, {
          id: Bun.randomUUIDv7(),
          provider: "acme",
          model: "acme-large",
          inputTokens: 300,
          outputTokens: 0,
          source: "provider_reported",
          ...body,
        }),
      status: async () => (await call(app, "GET", `${path}/upstream`, owner.token)).json,
      forward: () => forwardOnce(peerSql, upstream),
    }
  }

  beforeAll(async () => {
    console.log = () => {}
    peerSql = new SQL(DB_URL!)
    const exists = await peerSql`SELECT 1 FROM pg_database WHERE datname = ${HOME_DB}`
    if (exists.length === 0) await peerSql.unsafe(`CREATE DATABASE ${HOME_DB}`)
    // Only the database name changes; the rest of the URL is kept byte for byte.
    homeSql = new SQL(DB_URL!.replace(/\/[^/?]+(\?.*)?$/, `/${HOME_DB}$1`))
    await resetDatabase(peerSql)
    await resetDatabase(homeSql)
    await ensureBootstrapAdmin(homeSql, hashToken(homeAdmin))
    await ensureBootstrapAdmin(peerSql, hashToken(peerAdmin))
    home = createApp({ sql: homeSql })
    await seedPrices(home, homeAdmin)
    await seedPrices(createApp({ sql: peerSql }), peerAdmin)
  })
  afterAll(async () => {
    console.log = realLog
    await resetDatabase(homeSql)
    await homeSql.close()
    await resetDatabase(peerSql)
    await peerSql.close()
  })

  test("a reservation on the peer is first taken on the home node, under the same id", async () => {
    const p = await pair()
    const r = await p.reserve({ maxCostMicros: 4000 })
    expect(r.status).toBe(201)
    const b = await p.homeBudget()
    expect(b.reserved).toBe(4000)
    expect(b.remaining).toBe(6000)
    const held = (await homeSql`
      SELECT agent_id FROM reservation WHERE id = ${r.json.reservation.id}`) as any[]
    expect(held[0].agent_id).toBe(p.node.id)
  })

  test("asking again with the same id grants nothing twice on either node", async () => {
    const p = await pair()
    const id = Bun.randomUUIDv7()
    expect((await p.reserve({ id, maxCostMicros: 4000 })).status).toBe(201)
    expect((await p.reserve({ id, maxCostMicros: 4000 })).status).toBe(201)
    expect((await p.homeBudget()).reserved).toBe(4000)
  })

  test("the home node's refusal is the peer's refusal, and nothing is held here", async () => {
    const p = await pair(1000)
    const r = await p.reserve({ maxCostMicros: 1001 })
    expect(r.status).toBe(409)
    expect(r.json.upstream).toBe(true)
    expect(r.json.denials[0].reason).toBe("would_exceed_hard_limit")
    const local = (await peerSql`SELECT 1 FROM reservation WHERE project_id = ${p.id}`) as any[]
    expect(local.length).toBe(0)
  })

  test("with the home node unreachable nothing is granted", async () => {
    const p = await pair()
    homeUp = false
    try {
      const r = await p.reserve()
      expect(r.status).toBe(503)
      expect(r.json.error.code).toBe("upstream_unreachable")
      const local = (await peerSql`SELECT 1 FROM reservation WHERE project_id = ${p.id}`) as any[]
      expect(local.length).toBe(0)
    } finally {
      homeUp = true
    }
    expect((await p.reserve()).status).toBe(201)
  })

  test("a node with no upstream configured refuses instead of granting unchecked", async () => {
    const p = await pair()
    const bare = createApp({ sql: peerSql })
    const r = await call(bare, "POST", `/v1/projects/${p.id}/reservations`, p.agent.token, {
      id: Bun.randomUUIDv7(),
      maxCostMicros: 1,
      currency: "USD",
    })
    expect(r.status).toBe(503)
    expect(r.json.error.code).toBe("upstream_not_configured")
  })

  test("a local budget that refuses gives the home node's capacity back", async () => {
    const p = await pair()
    await call(p.app, "PUT", `/v1/projects/${p.id}/budgets/${Bun.randomUUIDv7()}`, p.owner.token, {
      scope: "project",
      window: "total",
      metric: "cost",
      currency: "USD",
      hardLimit: 500,
    })
    const r = await p.reserve({ maxCostMicros: 800 })
    expect(r.status).toBe(409)
    expect(r.json.upstream).toBeUndefined()
    const b = await p.homeBudget()
    expect(b.reserved).toBe(0)
    expect(b.remaining).toBe(10_000)
  })

  test("usage and the settlement reach the home node, which then counts what was spent", async () => {
    const p = await pair()
    const r = await p.reserve({ maxCostMicros: 4000 })
    const rid: string = r.json.reservation.id
    expect((await p.usage({ reservationId: rid })).status).toBe(201)
    expect((await p.settle(rid)).status).toBe(200)

    // Nothing has been forwarded yet: the home node still holds the whole ceiling.
    expect(await p.status()).toMatchObject({ usagePending: 1, closingsPending: 1 })
    expect((await p.homeBudget()).reserved).toBe(4000)

    expect(await p.forward()).toEqual({ usage: 1, closings: 1, rejected: 0, stalled: false })

    const b = await p.homeBudget()
    expect(b.used).toBe(300)
    expect(b.reserved).toBe(0)
    expect(b.remaining).toBe(9700)
    expect(await p.status()).toMatchObject({ usagePending: 0, closingsPending: 0 })
  })

  test("forwarding again sends nothing and records nothing twice", async () => {
    const p = await pair()
    const rid: string = (await p.reserve({ maxCostMicros: 4000 })).json.reservation.id
    await p.usage({ reservationId: rid })
    await p.settle(rid)
    await p.forward()
    const before = homeCalls
    expect(await p.forward()).toEqual({ usage: 0, closings: 0, rejected: 0, stalled: false })
    expect(homeCalls).toBe(before)
    expect((await p.homeBudget()).used).toBe(300)
  })

  test("a crash after the home node answered repeats the request without double counting", async () => {
    const p = await pair()
    const rid: string = (await p.reserve({ maxCostMicros: 4000 })).json.reservation.id
    const u = await p.usage({ reservationId: rid })
    await p.settle(rid)
    await p.forward()
    // As if the peer had lost the commit that marked both as done.
    await peerSql`UPDATE usage_record SET upstream_state = 'pending' WHERE id = ${u.json.usage.id}`
    await peerSql`UPDATE reservation SET upstream_state = 'closing' WHERE id = ${rid}`
    expect(await p.forward()).toEqual({ usage: 1, closings: 1, rejected: 0, stalled: false })
    const b = await p.homeBudget()
    expect(b.used).toBe(300)
    expect(b.reserved).toBe(0)
  })

  test("while the home node is down usage waits, then drains in order", async () => {
    const p = await pair()
    const rid: string = (await p.reserve({ maxCostMicros: 4000 })).json.reservation.id
    homeUp = false
    try {
      expect((await p.usage({ reservationId: rid })).status).toBe(201)
      expect((await p.usage({ reservationId: rid })).status).toBe(201)
      expect((await p.settle(rid)).status).toBe(200)
      expect(await p.forward()).toEqual({ usage: 0, closings: 0, rejected: 0, stalled: true })
      expect(await p.status()).toMatchObject({ usagePending: 2, closingsPending: 1 })
    } finally {
      homeUp = true
    }
    expect(await p.forward()).toEqual({ usage: 2, closings: 1, rejected: 0, stalled: false })
    const b = await p.homeBudget()
    expect(b.used).toBe(600)
    expect(b.reserved).toBe(0)
  })

  test("a release reaches the home node as a release", async () => {
    const p = await pair()
    const rid: string = (await p.reserve({ maxCostMicros: 4000 })).json.reservation.id
    await p.release(rid)
    await p.forward()
    const row = (await homeSql`SELECT state FROM reservation WHERE id = ${rid}`) as any[]
    expect(row[0].state).toBe("released")
    expect((await p.homeBudget()).remaining).toBe(10_000)
  })

  test("usage without a reservation is forwarded too", async () => {
    const p = await pair()
    await p.usage({})
    expect(await p.forward()).toMatchObject({ usage: 1, rejected: 0 })
    expect((await p.homeBudget()).used).toBe(300)
  })

  test("provider numbers that replace an estimate are forwarded again", async () => {
    const p = await pair()
    const id = Bun.randomUUIDv7()
    await p.usage({ id, source: "estimated", inputTokens: 100 })
    await p.forward()
    expect((await p.homeBudget()).used).toBe(100)
    await p.usage({ id, source: "provider_reported", inputTokens: 250 })
    expect(await p.forward()).toMatchObject({ usage: 1 })
    expect((await p.homeBudget()).used).toBe(250)
  })

  test("a record the home node refuses for good is set aside and does not block the rest", async () => {
    const p = await pair()
    const bad = await p.usage({})
    const good = await p.usage({})
    // The home node will refuse this one: it claims a reservation that does not exist there.
    const ghost = Bun.randomUUIDv7()
    await peerSql`
      INSERT INTO reservation (id, project_id, agent_id, currency, max_cost_micros, expires_at,
                               upstream_state)
      VALUES (${ghost}, ${p.id}, ${p.agent.id}, 'USD', 1, now() + interval '1 hour', 'open')`
    await peerSql`UPDATE usage_record SET reservation_id = ${ghost} WHERE id = ${bad.json.usage.id}`

    expect(await p.forward()).toMatchObject({ usage: 1, rejected: 1, stalled: false })
    expect(await p.status()).toMatchObject({ usagePending: 0, usageRejected: 1 })
    expect((await p.homeBudget()).used).toBe(300)
    expect(good.status).toBe(201)
  })

  test("two peers asking at once are never granted more than the home budget", async () => {
    const a = await pair(10_000)
    const b = await peer(a.homeId, a.node.token)
    const asks = Array.from({ length: 30 }, (_, i) =>
      (i % 2 === 0 ? a : b).reserve({ maxCostMicros: 1000 }),
    )
    const answers = await Promise.all(asks)
    const granted = answers.filter((r) => r.status === 201).length
    const refused = answers.filter((r) => r.status === 409).length
    expect(granted).toBe(10)
    expect(refused).toBe(20)
    const home = await a.homeBudget()
    expect(home.reserved).toBe(10_000)
    expect(home.remaining).toBe(0)
    const local = (await peerSql`
      SELECT count(*)::int AS n FROM reservation
      WHERE project_id IN (${a.id}, ${b.id}) AND state = 'held'`) as any[]
    expect(local[0].n).toBe(10)
  })

  test("a request that already came from another node is not passed on again", async () => {
    const p = await pair()
    const res = await p.app(
      new Request(`http://warren.test/v1/projects/${p.id}/reservations`, {
        method: "POST",
        headers: { authorization: `Bearer ${p.agent.token}`, "warren-federation-hop": "1" },
        body: JSON.stringify({ id: Bun.randomUUIDv7(), maxCostMicros: 1, currency: "USD" }),
      }),
    )
    expect(res.status).toBe(422)
    expect(((await res.json()) as any).error.code).toBe("federation_loop")
  })

  test("only the owner attaches or detaches a project, and detaching makes it local again", async () => {
    const p = await pair()
    const path = `/v1/projects/${p.id}/upstream`
    expect((await call(p.app, "PUT", path, p.agent.token, { projectId: null })).status).toBe(403)
    expect((await call(p.app, "PUT", path, p.owner.token, { projectId: "nope" })).status).toBe(422)
    expect((await call(p.app, "PUT", path, p.owner.token, { projectId: null })).status).toBe(200)
    expect((await p.status()).upstreamProjectId).toBeNull()

    const before = homeCalls
    expect((await p.reserve()).status).toBe(201)
    await p.usage({})
    expect(homeCalls).toBe(before)
    expect(await p.status()).toMatchObject({ usagePending: 0 })
  })

  test("attaching is recorded once as an event", async () => {
    const p = await pair()
    await call(p.app, "PUT", `/v1/projects/${p.id}/upstream`, p.owner.token, {
      projectId: p.homeId,
    })
    const events = (await peerSql`
      SELECT envelope FROM event_log
      WHERE project_id = ${p.id} AND type = 'warren.federation.upstream_set'`) as any[]
    expect(events.length).toBe(1)
  })

  test("this node's token for the home node never appears in an answer", async () => {
    const p = await pair(1)
    const r = await p.reserve({ maxCostMicros: 5 })
    homeUp = false
    const down = await p.reserve()
    homeUp = true
    const s = await p.status()
    expect(JSON.stringify([r.json, down.json, s])).not.toContain(p.node.token)
  })
})
