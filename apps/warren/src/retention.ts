/**
 * Retention: removes history older than the configured number of days.
 *
 * Kept regardless of age: events not yet published, events a consumer set aside
 * (`dead_event`) and events a knowledge record cites as evidence. State tables (tasks,
 * budgets, usage, knowledge) are not history and are never touched.
 */
import type { SQL } from "bun"

export interface RetentionPolicy {
  /** Days an event is kept. 0 keeps events forever. */
  readonly eventDays: number
  /** Days an identity audit record is kept. 0 keeps them forever. */
  readonly auditDays: number
}

export interface Pruned {
  readonly events: number
  readonly processed: number
  readonly audit: number
}

const BATCH = 5000

/** One batch per transaction, so a large backlog never holds a long lock. */
async function inBatches(sql: SQL, batch: (tx: SQL) => Promise<number>): Promise<number> {
  let total = 0
  for (;;) {
    const n = await sql.begin(async (tx) => {
      // Transaction-local: the append-only guards let only this transaction delete.
      await tx`SELECT set_config('warren.retention', 'on', true)`
      return batch(tx)
    })
    total += n
    if (n < BATCH) return total
  }
}

/** Removes published events older than `days`, with their outbox rows. */
export async function pruneEvents(sql: SQL, days: number): Promise<number> {
  if (days <= 0) return 0
  return inBatches(sql, async (tx) => {
    const rows = await tx`
      WITH cited AS (
        -- Evidence is stored as a JSON array or as a string holding one.
        SELECT x ->> 'ref' AS ref
        FROM knowledge k,
             jsonb_array_elements(CASE jsonb_typeof(k.evidence)
               WHEN 'array' THEN k.evidence
               WHEN 'string' THEN (k.evidence #>> '{}')::jsonb
               ELSE '[]'::jsonb END) x
        WHERE x ->> 'type' = 'event'),
      doomed AS (
        SELECT e.seq FROM event_log e
        WHERE e.recorded_at < now() - make_interval(days => ${days})
          AND NOT EXISTS (SELECT 1 FROM outbox o WHERE o.seq = e.seq AND o.published_at IS NULL)
          AND NOT EXISTS (SELECT 1 FROM dead_event d WHERE d.event_id = e.id)
          AND NOT EXISTS (SELECT 1 FROM cited c WHERE c.ref = e.id::text)
        ORDER BY e.seq
        LIMIT ${BATCH}
        FOR UPDATE OF e SKIP LOCKED),
      unqueued AS (
        DELETE FROM outbox WHERE seq IN (SELECT seq FROM doomed) RETURNING seq)
      DELETE FROM event_log WHERE seq IN (SELECT seq FROM doomed) RETURNING 1`
    return rows.length
  })
}

/**
 * Removes a consumer's memory of events that no longer exist. An event still in the log
 * can be replayed, so its record stays: it is what makes the replay harmless.
 */
export async function pruneProcessed(sql: SQL, days: number): Promise<number> {
  if (days <= 0) return 0
  return inBatches(sql, async (tx) => {
    const rows = await tx`
      DELETE FROM processed_event WHERE (consumer, event_id) IN (
        SELECT p.consumer, p.event_id FROM processed_event p
        WHERE p.processed_at < now() - make_interval(days => ${days})
          AND NOT EXISTS (SELECT 1 FROM event_log e WHERE e.id = p.event_id)
        LIMIT ${BATCH})
      RETURNING 1`
    return rows.length
  })
}

/** Removes identity audit records older than `days`. */
export async function pruneAudit(sql: SQL, days: number): Promise<number> {
  if (days <= 0) return 0
  return inBatches(sql, async (tx) => {
    const rows = await tx`
      DELETE FROM identity_audit WHERE seq IN (
        SELECT seq FROM identity_audit
        WHERE recorded_at < now() - make_interval(days => ${days})
        ORDER BY seq
        LIMIT ${BATCH})
      RETURNING 1`
    return rows.length
  })
}

/** Applies the whole policy once. Safe to run at any time and to repeat. */
export async function prune(sql: SQL, policy: RetentionPolicy): Promise<Pruned> {
  const events = await pruneEvents(sql, policy.eventDays)
  const processed = await pruneProcessed(sql, policy.eventDays)
  const audit = await pruneAudit(sql, policy.auditDays)
  return { events, processed, audit }
}
