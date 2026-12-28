/**
 * E6 — simulated provider rate limits. See docs/experiments/E6-rate-limits.md.
 * Usage: bun experiments/e6-rate-limits.ts [calls=200] [callers=16] [repetitions=2]
 */
import { SQL } from "bun"
import { generateToken, hashToken } from "../src/auth.ts"
import { ensureBootstrapAdmin } from "../src/bootstrap.ts"
import { migrate } from "../src/db/migrate.ts"
import { startServer } from "../src/http/server.ts"

const CALLS = Number(process.argv[2] ?? 200)
const CALLERS = Number(process.argv[3] ?? 16)
const REPS = Number(process.argv[4] ?? 2)
const REAL_RPM = 120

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

/** A stand-in provider: REAL_RPM requests per sliding minute, 429 + Retry-After beyond that. */
let accepted: number[] = []
let rejected = 0
const provider = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  async fetch() {
    const now = Date.now()
    accepted = accepted.filter((t) => t > now - 60_000)
    if (accepted.length >= REAL_RPM) {
      rejected++
      const wait = Math.ceil((accepted[0]! + 60_000 - now) / 1000)
      return new Response("slow down", { status: 429, headers: { "retry-after": String(wait) } })
    }
    accepted.push(now)
    await Bun.sleep(50)
    return new Response("ok")
  },
})
const providerUrl = `http://127.0.0.1:${provider.port}`

async function warren(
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

type Scenario = "backoff_only" | "honours_retry_after" | "governor" | "governor_wrong_limit"

async function run(scenario: Scenario, rep: number): Promise<void> {
  accepted = []
  rejected = 0
  const tag = Bun.randomUUIDv7().slice(-12)
  const pid = `e6-${tag}`
  const agent = (await warren("POST", "/v1/actors", admin, { kind: "agent", name: `e6-${tag}` }))
    .json
  const project = (
    await warren("POST", "/v1/projects", agent.token, { slug: `e6-${tag}`, name: "E6" })
  ).json.project.id
  await warren("PUT", `/v1/governor/providers/${pid}`, admin, { name: pid })
  if (scenario.startsWith("governor")) {
    await warren("PUT", `/v1/governor/providers/${pid}/limits/*`, admin, {
      requestsPerMinute: scenario === "governor" ? REAL_RPM : REAL_RPM * 2,
      confidence: "manual_estimate",
      sourceNote: "E6",
    })
  }

  let remaining = CALLS
  let attempts = 0
  let governorWaits = 0
  let maxAttemptsForOne = 0
  const t0 = performance.now()

  async function oneCall(): Promise<void> {
    let tries = 0
    for (;;) {
      let admission: string | null = null
      if (scenario.startsWith("governor")) {
        admission = Bun.randomUUIDv7()
        const a = await warren("POST", `/v1/governor/providers/${pid}/admissions`, agent.token, {
          id: admission,
          projectId: project,
          model: "m",
          priority: "critical",
        })
        if (a.status === 429) {
          governorWaits++
          await Bun.sleep(a.json.retryAfterMs)
          continue
        }
      }
      tries++
      attempts++
      const res = await fetch(providerUrl)
      await res.text()
      const retryAfterMs = Number(res.headers.get("retry-after") ?? 0) * 1000
      if (admission !== null) {
        await warren(
          "POST",
          `/v1/governor/providers/${pid}/admissions/${admission}`,
          agent.token,
          res.status === 429 ? { outcome: "rate_limited", retryAfterMs } : { outcome: "ok" },
        )
      }
      if (res.status === 200) break
      if (scenario === "backoff_only") {
        await Bun.sleep(Math.min(8000, 500 * 2 ** Math.min(tries, 4)) * (0.5 + Math.random()))
      } else if (scenario === "honours_retry_after") {
        await Bun.sleep(retryAfterMs)
      }
    }
    maxAttemptsForOne = Math.max(maxAttemptsForOne, tries)
  }

  await Promise.all(
    Array.from({ length: CALLERS }, async () => {
      while (remaining-- > 0) await oneCall()
    }),
  )
  process.stdout.write(
    `${JSON.stringify({
      experiment: "E6",
      scenario,
      rep,
      calls: CALLS,
      callers: CALLERS,
      providerRpm: REAL_RPM,
      providerRequests: attempts,
      provider429: rejected,
      requestsPerCall: Number((attempts / CALLS).toFixed(2)),
      worstCallAttempts: maxAttemptsForOne,
      governorWaits,
      seconds: Math.round((performance.now() - t0) / 1000),
    })}\n`,
  )
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const s of [
    "backoff_only",
    "honours_retry_after",
    "governor",
    "governor_wrong_limit",
  ] as const)
    await run(s, rep)
}
console.log = realLog
await provider.stop(true)
await sql.close()
process.exit(0)
