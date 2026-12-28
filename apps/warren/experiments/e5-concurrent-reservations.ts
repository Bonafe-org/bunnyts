/**
 * E5 — concurrent budget reservations. See docs/experiments/E5-concurrent-reservations.md.
 * Usage: bun experiments/e5-concurrent-reservations.ts [requests=300] [repetitions=10]
 */
import { SQL } from "bun"
import { generateToken, hashToken } from "../src/auth.ts"
import { ensureBootstrapAdmin } from "../src/bootstrap.ts"
import { migrate } from "../src/db/migrate.ts"
import { startServer } from "../src/http/server.ts"

const N = Number(process.argv[2] ?? 300)
const REPS = Number(process.argv[3] ?? 10)
const LIMIT = 50_000

const dbUrl = process.env["WARREN_TEST_DATABASE_URL"]
if (dbUrl === undefined || !new URL(dbUrl).pathname.endsWith("_test"))
  throw new Error("test database required")
const sql = new SQL(dbUrl)
await migrate(sql)
const admin = generateToken()
await ensureBootstrapAdmin(sql, hashToken(admin))
const realLog = console.log
console.log = () => {}
await using server = startServer({ sql, host: "127.0.0.1", port: 0 })
const base = `http://127.0.0.1:${server.port}`

async function call(
  method: string,
  path: string,
  token: string,
  body?: unknown,
): Promise<{ status: number; json: any }> {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}` },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  })
  return { status: res.status, json: await res.json() }
}

for (let rep = 1; rep <= REPS; rep++) {
  const tag = Bun.randomUUIDv7().slice(-12)
  const owner = (
    await call("POST", "/v1/actors", admin, { kind: "human", name: `e5-owner-${tag}` })
  ).json
  const project = (
    await call("POST", "/v1/projects", owner.token, { slug: `e5-${tag}`, name: "E5" })
  ).json.project.id
  // Eight agents, so requests contend on the project budget from different identities.
  const agents: string[] = []
  for (let i = 0; i < 8; i++) {
    const a = (
      await call("POST", "/v1/actors", admin, { kind: "agent", name: `e5-agent-${tag}-${i}` })
    ).json
    await call("PUT", `/v1/projects/${project}/members/${a.actor.id}`, owner.token, {
      role: "member",
    })
    agents.push(a.token)
  }
  await call("PUT", `/v1/projects/${project}/budgets/${Bun.randomUUIDv7()}`, owner.token, {
    scope: "project",
    window: "total",
    metric: "cost",
    currency: "USD",
    hardLimit: LIMIT,
  })

  const amounts = Array.from({ length: N }, () => 100 + Math.floor(Math.random() * 1900))
  const t0 = performance.now()
  const results = await Promise.all(
    amounts.map((maxCostMicros, i) =>
      call("POST", `/v1/projects/${project}/reservations`, agents[i % agents.length]!, {
        id: Bun.randomUUIDv7(),
        maxCostMicros,
        currency: "USD",
      }),
    ),
  )
  const ms = performance.now() - t0
  const granted = results.flatMap((r, i) =>
    r.status === 201
      ? [
          {
            id: r.json.reservation.id as string,
            amount: amounts[i]!,
            token: agents[i % agents.length]!,
          },
        ]
      : [],
  )
  const grantedSum = granted.reduce((s, g) => s + g.amount, 0)
  const refused = results.filter((r) => r.status === 409).length
  const other = results.length - granted.length - refused
  const smallestRefused = Math.min(
    ...amounts.filter((_, i) => results[i]!.status === 409),
    Infinity,
  )
  const held = (await call("GET", `/v1/projects/${project}/budgets`, owner.token)).json.budgets[0]

  // Release everything: all capacity must come back.
  await Promise.all(
    granted.map((g) =>
      call("POST", `/v1/projects/${project}/reservations/${g.id}/release`, g.token),
    ),
  )
  const after = (await call("GET", `/v1/projects/${project}/budgets`, owner.token)).json.budgets[0]

  process.stdout.write(
    `${JSON.stringify({
      experiment: "E5",
      rep,
      requests: N,
      limit: LIMIT,
      granted: granted.length,
      refused,
      otherStatuses: other,
      grantedSum,
      overLimit: Math.max(0, grantedSum - LIMIT),
      ledgerReserved: held.reserved,
      // A refusal is wrong if the request would still have fitted in what was left at the end.
      wronglyRefused: smallestRefused <= LIMIT - grantedSum,
      leakedAfterRelease: after.reserved,
      remainingAfterRelease: after.remaining,
      ms: Math.round(ms),
    })}\n`,
  )
}
console.log = realLog
await sql.close()
process.exit(0)
