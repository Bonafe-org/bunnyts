/**
 * E7 — restore rehearsal. See docs/experiments/E7-restore-rehearsal.md.
 * Usage: bun experiments/e7-restore-rehearsal.ts [events=1000] [repetitions=3]
 *
 * Dumps the test database, restores it into a database this script creates and drops
 * (`warren_e7_restore`), and checks that the copy is complete and usable. It never
 * restores over an existing database.
 */
import { SQL } from "bun"
import { join } from "node:path"
import { generateToken, hashToken } from "../src/auth.ts"
import { ensureBootstrapAdmin } from "../src/bootstrap.ts"
import { migrate } from "../src/db/migrate.ts"
import { type Broker, decodeEnvelope, openBroker } from "../src/events/broker.ts"
import { relayOnce, replay } from "../src/events/relay.ts"
import { createApp } from "../src/http/app.ts"
import { openLab, out } from "./lib.ts"

const N = Number(process.argv[2] ?? 1000)
const REPS = Number(process.argv[3] ?? 3)
const RESTORE_DB = "warren_e7_restore"
const DUMP = "/tmp/warren-e7.dump"
const COMPOSE_DIR = join(import.meta.dir, "..")

/** Runs a PostgreSQL client tool inside the database container; returns elapsed ms. */
async function pg(...args: string[]): Promise<number> {
  const started = performance.now()
  const proc = Bun.spawn(["docker", "compose", "exec", "-T", "postgres", ...args], {
    cwd: COMPOSE_DIR,
    stdout: "pipe",
    stderr: "pipe",
  })
  const [code, err] = await Promise.all([proc.exited, new Response(proc.stderr).text()])
  if (code !== 0) throw new Error(`${args[0]} failed (${code}): ${err.trim().slice(0, 300)}`)
  return performance.now() - started
}

interface TableState {
  readonly rows: number
  readonly digest: string
}

/** Row count and a digest of every row of every table, independent of physical order. */
async function snapshot(sql: SQL): Promise<Map<string, TableState>> {
  const tables = (await sql`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`) as {
    tablename: string
  }[]
  const state = new Map<string, TableState>()
  for (const { tablename } of tables) {
    const r = (await sql.unsafe(
      `SELECT count(*)::int AS rows,
              coalesce(md5(string_agg(md5(to_jsonb(t)::text), '' ORDER BY to_jsonb(t)::text)), '')
                AS digest
       FROM "${tablename}" t`,
    )) as { rows: number; digest: string }[]
    state.set(tablename, { rows: r[0]!.rows, digest: r[0]!.digest })
  }
  return state
}

async function count(sql: SQL, table: "event_log" | "identity_audit"): Promise<number> {
  const r = (await sql.unsafe(`SELECT count(*)::int AS n FROM ${table}`)) as { n: number }[]
  return r[0]!.n
}

async function refuses(run: () => Promise<unknown>): Promise<boolean> {
  try {
    await run()
    return false
  } catch (err) {
    return /append-only/.test((err as Error).message)
  }
}

for (let rep = 1; rep <= REPS; rep++) {
  await using lab = await openLab("e7")
  const source = lab.sql
  const sourceUrl = new URL(process.env["WARREN_TEST_DATABASE_URL"]!)
  const restoreUrl = new URL(sourceUrl)
  restoreUrl.pathname = `/${RESTORE_DB}`

  // --- Before the backup: some of everything, half of the events already published.
  const app = createApp({ sql: source })
  const call = async (
    handler: ReturnType<typeof createApp>,
    method: string,
    path: string,
    token: string,
    body?: unknown,
  ): Promise<{ status: number; json: any }> => {
    const res = await handler(
      new Request(`http://lab${path}`, {
        method,
        headers: { authorization: `Bearer ${token}` },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      }),
    )
    return { status: res.status, json: await res.json() }
  }
  // The lab's admin token is private to it; a second bootstrap token is this run's.
  const token = generateToken()
  await ensureBootstrapAdmin(source, hashToken(token))
  const project = lab.projectId
  const tag = Bun.randomUUIDv7().slice(-12)
  const agent = (
    await call(app, "POST", "/v1/actors", token, { kind: "agent", name: `e7-agent-${tag}` })
  ).json
  await call(app, "PUT", `/v1/projects/${project}/members/${agent.actor.id}`, token, {
    role: "member",
  })
  await call(app, "POST", `/v1/projects/${project}/tasks`, token, { kind: "e7.queued" })
  await call(app, "POST", `/v1/projects/${project}/tasks`, agent.token, { kind: "e7.proposed" })
  await call(app, "PUT", `/v1/projects/${project}/budgets/${Bun.randomUUIDv7()}`, token, {
    scope: "project",
    window: "total",
    metric: "cost",
    currency: "USD",
    hardLimit: 10_000,
  })
  await call(app, "POST", `/v1/projects/${project}/reservations`, agent.token, {
    id: Bun.randomUUIDv7(),
    maxCostMicros: 500,
    currency: "USD",
  })
  for (let i = 0; i < N; i++) {
    const status = await lab.post(Bun.randomUUIDv7(), { i })
    if (status !== 201) throw new Error(`event ${i}: status ${status}`)
    // Publish the first half, so the backup holds both published and pending events.
    if (i === Math.floor(N / 2)) while ((await relayOnce(source, lab.broker)) > 0);
  }
  const publishedBefore = await lab.streamMessages()
  const pendingBefore = await lab.pending()

  // --- Backup and restore.
  const before = await snapshot(source)
  const dumpMs = await pg("pg_dump", "-U", "warren", "--format=custom", "-f", DUMP, "warren_test")
  await pg("dropdb", "-U", "warren", "--if-exists", RESTORE_DB)
  await pg("createdb", "-U", "warren", RESTORE_DB)
  const restoreMs = await pg(
    "pg_restore",
    "-U",
    "warren",
    "--exit-on-error",
    "--dbname",
    RESTORE_DB,
    DUMP,
  )
  const dumpBytes = Number(
    await new Response(
      Bun.spawn(["docker", "compose", "exec", "-T", "postgres", "stat", "-c", "%s", DUMP], {
        cwd: COMPOSE_DIR,
      }).stdout,
    ).text(),
  )

  const restored = new SQL(restoreUrl.href)
  try {
    // --- 1. Every table has the same rows.
    const after = await snapshot(restored)
    const different = [...before].filter(([name, s]) => {
      const r = after.get(name)
      return r === undefined || r.rows !== s.rows || r.digest !== s.digest
    })
    const missingTables = [...before.keys()].filter((t) => !after.has(t))
    const totalRows = [...before.values()].reduce((sum, s) => sum + s.rows, 0)

    // --- 2. The schema is the one the code expects: nothing to migrate.
    const migration = await migrate(restored)

    // --- 3. The rules came with the data.
    const eventLogProtected = await refuses(() => restored`UPDATE event_log SET type = 'x.y'`)
    const auditProtected = await refuses(() => restored`DELETE FROM identity_audit`)

    // --- 4. The service works on the copy: old credentials, old data, new writes.
    const restoredApp = createApp({ sql: restored })
    const events = await call(restoredApp, "GET", `/v1/projects/${project}/events?limit=500`, token)
    const sourceEvents = await call(app, "GET", `/v1/projects/${project}/events?limit=500`, token)
    const sameEvents = JSON.stringify(events.json) === JSON.stringify(sourceEvents.json)
    const maxSeq = (
      (await restored`SELECT max(seq)::text AS m FROM event_log`) as { m: string }[]
    )[0]!.m
    const appended = await call(restoredApp, "POST", `/v1/projects/${project}/events`, token, {
      type: "experiment.restore.checked",
      schemaVersion: 1,
      payload: {},
    })
    const seqContinues = appended.status === 201 && BigInt(appended.json.seq) > BigInt(maxSeq)
    const auditBefore = await count(restored, "identity_audit")
    const rotated = await call(
      restoredApp,
      "POST",
      `/v1/actors/${agent.actor.id}/tokens`,
      token,
      {},
    )
    const auditContinues =
      rotated.status === 201 && (await count(restored, "identity_audit")) === auditBefore + 1
    // Control: the comparison must notice the writes just made to the copy.
    const afterWrites = await snapshot(restored)
    const divergedAfterWrites = [...before]
      .filter(([name, s]) => afterWrites.get(name)?.digest !== s.digest)
      .map(([name]) => name)
    // The source must not have noticed any of it.
    const sourceUntouched =
      JSON.stringify([...(await snapshot(source))]) === JSON.stringify([...before])

    // --- 5. An empty broker is refilled from the copy.
    const run = `e7r${Date.now().toString(36)}`
    const emptyStream = (label: string): Promise<Broker> =>
      openBroker({
        url: process.env["WARREN_TEST_NATS_URL"]!,
        user: process.env["WARREN_NATS_USER"]!,
        password: process.env["WARREN_NATS_PASSWORD"]!,
        stream: `WARREN_EXP_${run}_${label}`,
        subjectPrefix: `we${run}${label}`,
      })
    const drain = async (broker: Broker): Promise<void> => {
      while ((await relayOnce(restored, broker)) > 0);
    }
    const remove = async (broker: Broker): Promise<void> => {
      try {
        await broker.jsm.streams.delete(broker.stream)
      } catch {
        // A throwaway stream left behind is harmless; the measurements are already out.
      }
    }

    // 5a. Started without replaying: only what was never published goes out.
    await using unreplayed = await emptyStream("a")
    let afterPending: number
    try {
      await drain(unreplayed)
      afterPending = (await unreplayed.jsm.streams.info(unreplayed.stream)).state.messages
    } finally {
      await remove(unreplayed)
    }

    // 5b. The documented order: replay, then start. Every event, once.
    await using refilled = await emptyStream("b")
    try {
      const refillStarted = performance.now()
      const projects = (await restored`SELECT id FROM project`) as { id: string }[]
      let requeued = 0
      for (const p of projects) requeued += await replay(restored, { projectId: p.id })
      await drain(refilled)
      const refillMs = performance.now() - refillStarted

      // Compare by event id, not by count.
      const state = (await refilled.jsm.streams.info(refilled.stream)).state
      const inStream: string[] = []
      for (let seq = state.first_seq; seq <= state.last_seq && state.messages > 0; seq++) {
        const message = await refilled.jsm.streams.getMessage(refilled.stream, { seq })
        if (message !== null) inStream.push(decodeEnvelope(message.data).id)
      }
      const stored = new Set(
        ((await restored`SELECT id FROM event_log`) as { id: string }[]).map((r) => r.id),
      )
      const published = new Set(inStream)
      const missingFromStream = [...stored].filter((id) => !published.has(id)).length
      const unknownInStream = [...published].filter((id) => !stored.has(id)).length

      out({
        experiment: "E7",
        rep,
        events: N,
        tables: before.size,
        totalRows,
        dumpBytes,
        dumpMs: Math.round(dumpMs),
        restoreMs: Math.round(restoreMs),
        tablesDifferent: different.map(([name]) => name),
        missingTables,
        migrationsPending: migration.applied.length,
        eventLogProtected,
        auditProtected,
        oldTokenWorks: events.status === 200,
        sameEvents,
        seqContinues,
        auditContinues,
        sourceUntouched,
        divergedAfterWrites,
        publishedBeforeBackup: publishedBefore,
        pendingBeforeBackup: pendingBefore,
        // The +1 is the event appended to the copy in step 4.
        streamWithoutReplay: afterPending,
        expectedWithoutReplay: pendingBefore + 1,
        requeuedByReplay: requeued,
        eventsInCopy: stored.size,
        streamAfterReplay: inStream.length,
        missingFromStream,
        duplicatedInStream: inStream.length - published.size,
        unknownInStream,
        refillMs: Math.round(refillMs),
      })
    } finally {
      await remove(refilled)
    }
  } finally {
    await restored.close()
    await pg("dropdb", "-U", "warren", "--if-exists", RESTORE_DB)
    await pg("rm", "-f", DUMP)
  }
}
process.exit(0)
