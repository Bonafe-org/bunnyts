/**
 * Retention against a real database (and, for the stream, a real broker).
 * Skipped unless WARREN_TEST_DATABASE_URL is set.
 */
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test"
import { SQL } from "bun"
import { openBroker } from "../src/events/broker.ts"
import { prune, pruneAudit, pruneEvents, pruneProcessed } from "../src/retention.ts"
import { resetDatabase } from "./helpers.ts"

// Every test empties the database first, which alone can take seconds on a busy machine.
setDefaultTimeout(60_000)

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]
const NATS_URL = process.env["WARREN_TEST_NATS_URL"]
if (DB_URL === undefined) {
  console.warn("retention integration tests skipped: set WARREN_TEST_DATABASE_URL")
}

describe.skipIf(DB_URL === undefined)("retention", () => {
  let sql: SQL
  let actorId: string
  let projectId: string

  /** Stores an event `ageDays` old. `published: false` leaves it waiting in the outbox. */
  async function event(ageDays: number, published = true): Promise<string> {
    const id = Bun.randomUUIDv7()
    const rows = (await sql`
      INSERT INTO event_log (id, project_id, type, schema_version, occurred_at, actor_id,
                             correlation_id, envelope, recorded_at)
      VALUES (${id}, ${projectId}, 'test.happened', 1, now(), ${actorId}, ${Bun.randomUUIDv7()},
              '{}'::jsonb, now() - make_interval(days => ${ageDays}))
      RETURNING seq`) as { seq: string }[]
    await sql`
      INSERT INTO outbox (seq, published_at)
      VALUES (${String(rows[0]!.seq)}, ${published ? new Date() : null})`
    return id
  }

  async function auditRecord(ageDays: number): Promise<void> {
    await sql`
      INSERT INTO identity_audit (action, by_actor_id, actor_id, detail, recorded_at)
      VALUES ('token.issued', ${actorId}, ${actorId}, '{}'::jsonb,
              now() - make_interval(days => ${ageDays}))`
  }

  async function exists(id: string): Promise<boolean> {
    return ((await sql`SELECT 1 FROM event_log WHERE id = ${id}`) as unknown[]).length === 1
  }
  async function count(table: "event_log" | "outbox" | "identity_audit" | "processed_event") {
    const rows = (await sql`SELECT count(*)::int AS n FROM ${sql(table)}`) as { n: number }[]
    return rows[0]!.n
  }

  beforeAll(async () => {
    sql = new SQL(DB_URL!)
  })
  beforeEach(async () => {
    await resetDatabase(sql)
    actorId = Bun.randomUUIDv7()
    projectId = Bun.randomUUIDv7()
    await sql`INSERT INTO actor (id, kind, name) VALUES (${actorId}, 'human', ${`h-${actorId}`})`
    await sql`
      INSERT INTO project (id, slug, name, created_by)
      VALUES (${projectId}, ${`p-${projectId}`}, 'p', ${actorId})`
  })
  afterAll(async () => {
    await resetDatabase(sql)
    await sql.close()
  })

  test("removes published events past the limit, with their outbox rows, and nothing newer", async () => {
    const old = await event(31)
    const older = await event(400)
    const recent = await event(29)
    const fresh = await event(0)

    expect(await pruneEvents(sql, 30)).toBe(2)

    expect(await exists(old)).toBe(false)
    expect(await exists(older)).toBe(false)
    expect(await exists(recent)).toBe(true)
    expect(await exists(fresh)).toBe(true)
    expect(await count("outbox")).toBe(2)
  })

  test("running it again removes nothing", async () => {
    await event(31)
    await event(1)
    expect(await pruneEvents(sql, 30)).toBe(1)
    expect(await pruneEvents(sql, 30)).toBe(0)
    expect(await count("event_log")).toBe(1)
  })

  test("an event that was never published is kept, however old", async () => {
    const waiting = await event(90, false)
    expect(await pruneEvents(sql, 30)).toBe(0)
    expect(await exists(waiting)).toBe(true)
    expect(await count("outbox")).toBe(1)
  })

  test("an event a consumer set aside is kept until someone deals with it", async () => {
    const dead = await event(90)
    await sql`
      INSERT INTO dead_event (consumer, event_id, deliveries, error)
      VALUES ('c', ${dead}, 5, 'boom')`
    expect(await pruneEvents(sql, 30)).toBe(0)

    await sql`DELETE FROM dead_event`
    expect(await pruneEvents(sql, 30)).toBe(1)
    expect(await exists(dead)).toBe(false)
  })

  test("an event cited as evidence by a knowledge record is kept", async () => {
    const cited = await event(90)
    const citedToo = await event(90)
    const other = await event(90)
    // Both shapes evidence is stored in: a string holding the array, and the array.
    await sql`
      INSERT INTO knowledge (id, project_id, statement, evidence, author_id)
      VALUES (${Bun.randomUUIDv7()}, ${projectId}, 's',
              ${JSON.stringify([{ type: "event", ref: cited }])}::jsonb, ${actorId})`
    await sql`
      INSERT INTO knowledge (id, project_id, statement, evidence, author_id)
      VALUES (${Bun.randomUUIDv7()}, ${projectId}, 't',
              jsonb_build_array(jsonb_build_object('type', 'event', 'ref', ${citedToo}::text)),
              ${actorId})`
    const shapes = (await sql`
      SELECT DISTINCT jsonb_typeof(evidence) AS t FROM knowledge ORDER BY 1`) as { t: string }[]
    expect(shapes.map((r) => r.t)).toEqual(["array", "string"])

    expect(await pruneEvents(sql, 30)).toBe(1)
    expect(await exists(cited)).toBe(true)
    expect(await exists(citedToo)).toBe(true)
    expect(await exists(other)).toBe(false)
  })

  test("0 days keeps everything", async () => {
    await event(4000)
    await auditRecord(4000)
    expect(await prune(sql, { eventDays: 0, auditDays: 0 })).toEqual({
      events: 0,
      processed: 0,
      audit: 0,
    })
    expect(await count("event_log")).toBe(1)
    expect(await count("identity_audit")).toBe(1)
  })

  test("more events than one batch are all removed", async () => {
    await sql`
      WITH e AS (
        INSERT INTO event_log (id, project_id, type, schema_version, occurred_at, actor_id,
                               correlation_id, envelope, recorded_at)
        SELECT gen_random_uuid(), ${projectId}, 'test.happened', 1, now(), ${actorId},
               gen_random_uuid(), '{}'::jsonb, now() - interval '40 days'
        FROM generate_series(1, 5200)
        RETURNING seq)
      INSERT INTO outbox (seq, published_at) SELECT seq, now() FROM e`
    const recent = await event(1)
    expect(await pruneEvents(sql, 30)).toBe(5200)
    expect(await count("event_log")).toBe(1)
    expect(await exists(recent)).toBe(true)
  })

  test("outside the retention job the log still refuses every delete and update", async () => {
    const old = await event(90)
    await expect(sql`DELETE FROM event_log WHERE id = ${old}`.then()).rejects.toThrow(/append-only/)
    await expect(sql`UPDATE event_log SET type = 'x.y'`.then()).rejects.toThrow(/append-only/)
    expect(await exists(old)).toBe(true)
  })

  test("even the retention job cannot delete the last day or update anything", async () => {
    const fresh = await event(0)
    const old = await event(90)
    const asJob = (run: (tx: SQL) => Promise<unknown>) =>
      sql.begin(async (tx) => {
        await tx`SELECT set_config('warren.retention', 'on', true)`
        await run(tx)
      })

    await expect(
      asJob(async (tx) => {
        await tx`DELETE FROM outbox`
        await tx`DELETE FROM event_log WHERE id = ${fresh}`
      }),
    ).rejects.toThrow(/append-only/)
    await expect(
      asJob((tx) => tx`UPDATE event_log SET type = 'x.y' WHERE id = ${old}`),
    ).rejects.toThrow(/append-only/)
    await expect(asJob((tx) => tx`UPDATE identity_audit SET action = 'x'`)).resolves.toBeUndefined()

    expect(await exists(fresh)).toBe(true)
    expect(await exists(old)).toBe(true)
    // The setting ended with its transaction.
    await expect(sql`DELETE FROM event_log WHERE id = ${old}`.then()).rejects.toThrow(/append-only/)
  })

  test("a consumer forgets an event only once the event itself is gone", async () => {
    const kept = await event(29)
    const gone = Bun.randomUUIDv7()
    const goneRecently = Bun.randomUUIDv7()
    await sql`
      INSERT INTO processed_event (consumer, event_id, processed_at) VALUES
        ('c', ${kept}, now() - interval '40 days'),
        ('c', ${gone}, now() - interval '40 days'),
        ('c', ${goneRecently}, now() - interval '2 days')`

    expect(await pruneProcessed(sql, 30)).toBe(1)

    const left = (await sql`SELECT event_id FROM processed_event ORDER BY event_id`) as {
      event_id: string
    }[]
    expect(left.map((r) => r.event_id).sort()).toEqual([kept, goneRecently].sort())
  })

  test("audit records past the limit are removed, newer ones kept, ordinary deletes refused", async () => {
    await auditRecord(31)
    await auditRecord(29)
    await expect(sql`DELETE FROM identity_audit`.then()).rejects.toThrow(/append-only/)

    expect(await pruneAudit(sql, 30)).toBe(1)
    expect(await pruneAudit(sql, 30)).toBe(0)
    expect(await count("identity_audit")).toBe(1)
  })

  test("the two limits are independent", async () => {
    await event(40)
    await auditRecord(40)
    expect(await prune(sql, { eventDays: 30, auditDays: 365 })).toEqual({
      events: 1,
      processed: 0,
      audit: 0,
    })
  })

  describe.skipIf(NATS_URL === undefined)("on the broker", () => {
    const DAY_NS = 86_400_000 * 1_000_000
    const options = (maxAgeDays?: number) => ({
      url: NATS_URL!,
      user: process.env["WARREN_NATS_USER"] ?? "warren",
      password: process.env["WARREN_NATS_PASSWORD"] ?? "",
      stream: `WARREN_TEST_RET_${projectId.replaceAll("-", "")}`,
      subjectPrefix: `ret${projectId.replaceAll("-", "")}`,
      ...(maxAgeDays !== undefined && { maxAgeDays }),
    })

    test("a new stream gets the limit, an existing one is brought to it, and is left alone when none is given", async () => {
      const a = await openBroker(options(30))
      try {
        expect((await a.jsm.streams.info(a.stream)).config.max_age).toBe(30 * DAY_NS)
        await a[Symbol.asyncDispose]()

        const b = await openBroker(options(7))
        expect((await b.jsm.streams.info(b.stream)).config.max_age).toBe(7 * DAY_NS)
        await b[Symbol.asyncDispose]()

        const c = await openBroker(options())
        expect((await c.jsm.streams.info(c.stream)).config.max_age).toBe(7 * DAY_NS)
        await c[Symbol.asyncDispose]()

        const d = await openBroker(options(0))
        expect((await d.jsm.streams.info(d.stream)).config.max_age).toBe(0)
        await d[Symbol.asyncDispose]()
      } finally {
        const z = await openBroker(options())
        await z.jsm.streams.delete(z.stream)
        await z[Symbol.asyncDispose]()
      }
    })
  })
})
