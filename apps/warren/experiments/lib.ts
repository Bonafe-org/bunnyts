/**
 * Shared setup for the experiments in docs/experiments/. They run against the test
 * database and a throwaway stream, never against real data.
 */
import { SQL } from "bun"
import { generateToken, hashToken } from "../src/auth.ts"
import { ensureBootstrapAdmin } from "../src/bootstrap.ts"
import { migrate } from "../src/db/migrate.ts"
import { type Broker, openBroker } from "../src/events/broker.ts"
import { createApp } from "../src/http/app.ts"

export interface Lab extends AsyncDisposable {
  readonly sql: SQL
  readonly broker: Broker
  readonly projectId: string
  /** Appends one event through the HTTP handler; returns the status code. */
  post(id: string, payload: Record<string, unknown>): Promise<number>
  streamMessages(): Promise<number>
  pending(): Promise<number>
  /** Rows written by the experiment's consumer, and how many event ids appear twice. */
  effects(): Promise<{ rows: number; duplicated: number }>
}

function required(name: string): string {
  const value = process.env[name]
  if (value === undefined || value === "") throw new Error(`${name} is not set`)
  return value
}

export async function openLab(tag: string): Promise<Lab> {
  const dbUrl = required("WARREN_TEST_DATABASE_URL")
  if (!new URL(dbUrl).pathname.endsWith("_test")) throw new Error("not a test database")
  const run = `${tag}_${Date.now().toString(36)}`
  const sql = new SQL(dbUrl)
  await migrate(sql)
  // Deliberately no unique constraint: a duplicate effect must be visible, not rejected.
  await sql`CREATE TABLE IF NOT EXISTS experiment_effect (run text NOT NULL, event_id uuid NOT NULL)`
  // Leftovers from earlier runs would be relayed into this run's stream.
  await sql`UPDATE outbox SET published_at = now() WHERE published_at IS NULL`

  const adminToken = generateToken()
  await ensureBootstrapAdmin(sql, hashToken(adminToken))
  const broker = await openBroker({
    url: required("WARREN_TEST_NATS_URL"),
    user: required("WARREN_NATS_USER"),
    password: required("WARREN_NATS_PASSWORD"),
    stream: `WARREN_EXP_${run}`,
    subjectPrefix: `we${run.replaceAll("_", "")}`,
  })

  // Logging 1000s of request lines would dominate the run.
  const realLog = console.log
  console.log = () => {}
  const app = createApp({ sql })
  const call = async (path: string, body: unknown): Promise<Response> =>
    app(
      new Request(`http://lab${path}`, {
        method: "POST",
        headers: { authorization: `Bearer ${adminToken}` },
        body: JSON.stringify(body),
      }),
    )
  const created = await call("/v1/projects", { slug: run.replaceAll("_", "-"), name: run })
  const projectId = ((await created.json()) as { project: { id: string } }).project.id

  return {
    sql,
    broker,
    projectId,
    post: async (id, payload) =>
      (
        await call(`/v1/projects/${projectId}/events`, {
          id,
          type: "experiment.sample.recorded",
          schemaVersion: 1,
          payload,
        })
      ).status,
    streamMessages: async () => (await broker.jsm.streams.info(broker.stream)).state.messages,
    pending: async () =>
      (
        (await sql`SELECT count(*)::int AS n FROM outbox WHERE published_at IS NULL`)[0] as {
          n: number
        }
      ).n,
    effects: async () => {
      const r = (
        await sql`
        SELECT count(*)::int AS rows, (count(*) - count(DISTINCT event_id))::int AS duplicated
        FROM experiment_effect WHERE run = ${run}`
      )[0] as { rows: number; duplicated: number }
      return r
    },
    effectRun: run,
    async [Symbol.asyncDispose]() {
      console.log = realLog
      await sql`DELETE FROM experiment_effect WHERE run = ${run}`
      try {
        await broker.jsm.streams.delete(broker.stream)
      } catch {
        /* stream already gone */
      }
      await broker[Symbol.asyncDispose]()
      await sql.close()
    },
  } as Lab & { effectRun: string }
}

export function runOf(lab: Lab): string {
  return (lab as Lab & { effectRun: string }).effectRun
}

export async function until(check: () => Promise<boolean>, ms: number): Promise<number> {
  const started = performance.now()
  while (!(await check())) {
    if (performance.now() - started > ms) throw new Error("condition not met in time")
    await Bun.sleep(50)
  }
  return performance.now() - started
}

export function summary(values: number[]): { min: number; median: number; max: number } {
  const s = [...values].sort((a, b) => a - b)
  return { min: s[0]!, median: s[Math.floor(s.length / 2)]!, max: s.at(-1)! }
}

export const out = (o: unknown): void => void process.stdout.write(`${JSON.stringify(o)}\n`)
