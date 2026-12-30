/**
 * E8 — budget federation between nodes. See docs/experiments/E8-budget-federation.md.
 * Usage: bun experiments/e8-budget-federation.ts [requests=300] [repetitions=5]
 *
 * One home node and two peer nodes, each a real HTTP listener with its own database
 * (the test database, `warren_federation_test` and `warren_federation_b_test`; the last
 * two are created if missing). Everything runs in this process, over loopback.
 */
import { SQL } from "bun"
import { generateToken, hashToken } from "../src/auth.ts"
import { ensureBootstrapAdmin } from "../src/bootstrap.ts"
import { migrate } from "../src/db/migrate.ts"
import { forwardOnce, type Upstream } from "../src/governor/federation.ts"
import { startServer, type WarrenServer } from "../src/http/server.ts"
import { out } from "./lib.ts"

const N = Number(process.argv[2] ?? 300)
const REPS = Number(process.argv[3] ?? 5)
const LIMIT = 50_000
const SEQUENTIAL = 100
const HOME_DB = "warren_federation_test"
const PEER_B_DB = "warren_federation_b_test"
/** Requests in flight at once. This process is client and three nodes; Bun allows 256 outbound requests in total. */
const CONCURRENCY = 100

const dbUrl = process.env["WARREN_TEST_DATABASE_URL"]
if (dbUrl === undefined || !new URL(dbUrl).pathname.endsWith("_test"))
  throw new Error("test database required")
const peerSql = new SQL(dbUrl)
for (const name of [HOME_DB, PEER_B_DB]) {
  if ((await peerSql`SELECT 1 FROM pg_database WHERE datname = ${name}`).length === 0) {
    await peerSql.unsafe(`CREATE DATABASE ${name}`)
  }
}
const other = (name: string) => new SQL(dbUrl.replace(/\/[^/?]+(\?.*)?$/, `/${name}$1`))
const homeSql = other(HOME_DB)
const peerBSql = other(PEER_B_DB)
await migrate(peerSql)
await migrate(peerBSql)
await migrate(homeSql)
const homeAdmin = generateToken()
const peerAdmin = generateToken()
await ensureBootstrapAdmin(homeSql, hashToken(homeAdmin))
await ensureBootstrapAdmin(peerSql, hashToken(peerAdmin))
await ensureBootstrapAdmin(peerBSql, hashToken(peerAdmin))
console.log = () => {}

const rate = { perMinute: 10_000_000 }
await using home = startServer({ sql: homeSql, host: "127.0.0.1", port: 0, rate })
const homeBase = `http://127.0.0.1:${home.port}`

async function call(base: string, method: string, path: string, token: string, body?: unknown) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}` },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  })
  return { status: res.status, json: (await res.json()) as any }
}
const quantile = (v: number[], q: number) =>
  [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * q))]!
const ms = (n: number) => Math.round(n * 10) / 10

// Invented prices on the home node: 1 USD per million tokens, so 1 token costs 1 micro.
await call(homeBase, "PUT", "/v1/governor/providers/acme", homeAdmin, { name: "Acme" })
await call(homeBase, "PUT", "/v1/governor/providers/acme/models/acme-large", homeAdmin)
const catalog = await call(homeBase, "PUT", "/v1/governor/catalogs/1", homeAdmin, {
  effectiveFrom: "2020-01-01T00:00:00Z",
  currency: "USD",
  sourceNote: "E8 fixture",
  prices: [
    {
      provider: "acme",
      model: "acme-large",
      inputMicrosPerMTok: 1_000_000,
      outputMicrosPerMTok: 1_000_000,
    },
  ],
})
if (catalog.status !== 200 && catalog.status !== 201) throw new Error(`catalog: ${catalog.status}`)

for (let rep = 1; rep <= REPS; rep++) {
  const tag = Bun.randomUUIDv7().slice(-12)
  const actor = async (base: string, admin: string, kind: string, name: string) =>
    (await call(base, "POST", "/v1/actors", admin, { kind, name: `e8-${name}-${tag}` })).json

  // Home: the project that owns the budget, and one service actor per peer node.
  const homeOwner = await actor(homeBase, homeAdmin, "human", "owner")
  const homeProject: string = (
    await call(homeBase, "POST", "/v1/projects", homeOwner.token, { slug: `e8-${tag}`, name: "E8" })
  ).json.project.id
  const hp = `/v1/projects/${homeProject}`
  await call(homeBase, "PUT", `${hp}/budgets/${Bun.randomUUIDv7()}`, homeOwner.token, {
    scope: "project",
    window: "total",
    metric: "cost",
    currency: "USD",
    hardLimit: LIMIT,
  })
  const homeBudget = async () =>
    (await call(homeBase, "GET", `${hp}/budgets`, homeOwner.token)).json.budgets[0] as {
      used: number
      reserved: number
      remaining: number
    }

  const peers: {
    server: WarrenServer
    base: string
    path: string
    token: string
    upstream: Upstream
    sql: SQL
  }[] = []
  for (const [name, sql] of [
    ["a", peerSql],
    ["b", peerBSql],
  ] as const) {
    const node = await actor(homeBase, homeAdmin, "service", `node-${name}`)
    await call(homeBase, "PUT", `${hp}/members/${node.actor.id}`, homeOwner.token, {
      role: "member",
    })
    const upstream: Upstream = { baseUrl: homeBase, token: node.token }
    const server = startServer({ sql, host: "127.0.0.1", port: 0, rate, upstream })
    const base = `http://127.0.0.1:${server.port}`
    const owner = await actor(base, peerAdmin, "human", `owner-${name}`)
    const agent = await actor(base, peerAdmin, "agent", `agent-${name}`)
    const project: string = (
      await call(base, "POST", "/v1/projects", owner.token, {
        slug: `e8-${name}-${tag}`,
        name: "E8",
      })
    ).json.project.id
    const path = `/v1/projects/${project}`
    await call(base, "PUT", `${path}/members/${agent.actor.id}`, owner.token, { role: "member" })
    await call(base, "PUT", `${path}/upstream`, owner.token, { projectId: homeProject })
    peers.push({ server, base, path, token: agent.token as string, upstream, sql })
  }

  // 1. What asking the home node costs: the same reservation, taken directly and through a peer.
  const timed = async (base: string, path: string, token: string) => {
    const t: number[] = []
    for (let i = 0; i < SEQUENTIAL; i++) {
      const id = Bun.randomUUIDv7()
      const started = performance.now()
      const r = await call(base, "POST", `${path}/reservations`, token, {
        id,
        maxCostMicros: 1,
        currency: "USD",
      })
      t.push(performance.now() - started)
      if (r.status !== 201) throw new Error(`unexpected ${r.status}`)
      await call(base, "POST", `${path}/reservations/${id}/release`, token)
    }
    return t
  }
  const direct = await timed(homeBase, hp, homeOwner.token)
  const viaPeer = await timed(peers[0]!.base, peers[0]!.path, peers[0]!.token)
  // The releases above still have to reach the home node before the contention run.
  let left = 1
  while (left > 0) left = (await forwardOnce(peers[0]!.sql, peers[0]!.upstream)).closings
  const afterReleases = await homeBudget()

  // 2. Both peers ask at once for more than the budget holds.
  const asks = Array.from({ length: N }, (_, i) => ({
    peer: peers[i % 2]!,
    id: Bun.randomUUIDv7(),
    amount: 100 + Math.floor(Math.random() * 1900),
  }))
  const started = performance.now()
  const answers: { status: number; json: any }[] = []
  let next = 0
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < asks.length) {
        const i = next++
        const a = asks[i]!
        answers[i] = await call(a.peer.base, "POST", `${a.peer.path}/reservations`, a.peer.token, {
          id: a.id,
          maxCostMicros: a.amount,
          currency: "USD",
        })
      }
    }),
  )
  const contentionMs = performance.now() - started
  const granted = asks.filter((_, i) => answers[i]!.status === 201)
  const sumGranted = granted.reduce((s, a) => s + a.amount, 0)
  const other = answers.filter((r) => r.status !== 201 && r.status !== 409).length
  const histogram: Record<string, number> = {}
  for (const r of answers) {
    const k = `${r.status}:${r.json?.error?.code ?? ""}`
    histogram[k] = (histogram[k] ?? 0) + 1
  }
  const smallestRefused = Math.min(
    ...asks.filter((_, i) => answers[i]!.status === 409).map((a) => a.amount),
  )
  const held = await homeBudget()

  // 3. Each granted execution spends half its ceiling and settles; then the queues drain.
  let spent = 0
  for (const g of granted) {
    const tokens = Math.floor(g.amount / 2)
    spent += tokens
    await call(g.peer.base, "POST", `${g.peer.path}/usage`, g.peer.token, {
      id: Bun.randomUUIDv7(),
      provider: "acme",
      model: "acme-large",
      inputTokens: tokens,
      outputTokens: 0,
      source: "provider_reported",
      reservationId: g.id,
    })
    await call(g.peer.base, "POST", `${g.peer.path}/reservations/${g.id}/settle`, g.peer.token)
  }
  const drainStarted = performance.now()
  let passes = 0
  let rejected = 0
  for (;;) {
    const f = await forwardOnce(peers[0]!.sql, peers[0]!.upstream)
    const g = await forwardOnce(peers[1]!.sql, peers[1]!.upstream)
    passes++
    rejected += f.rejected + g.rejected
    if (f.usage + f.closings + g.usage + g.closings === 0) break
  }
  const drainMs = performance.now() - drainStarted
  const settled = await homeBudget()

  out({
    rep,
    directP50Ms: ms(quantile(direct, 0.5)),
    directP95Ms: ms(quantile(direct, 0.95)),
    viaPeerP50Ms: ms(quantile(viaPeer, 0.5)),
    viaPeerP95Ms: ms(quantile(viaPeer, 0.95)),
    reservedAfterReleases: afterReleases.reserved,
    requests: N,
    granted: granted.length,
    sumGranted,
    overLimit: Math.max(0, sumGranted - LIMIT),
    homeReservedWhileHeld: held.reserved,
    refusedThoughItFitted: smallestRefused <= LIMIT - sumGranted,
    otherStatuses: other,
    histogram,
    contentionMs: Math.round(contentionMs),
    spent,
    homeUsedAfterDrain: settled.used,
    homeReservedAfterDrain: settled.reserved,
    rejected,
    drainPasses: passes,
    drainMs: Math.round(drainMs),
  })
  for (const p of peers) await p.server[Symbol.asyncDispose]()
}
await peerSql.close()
await peerBSql.close()
await homeSql.close()
