import type { SQL } from "bun"
import type { Envelope } from "../domain/envelope.ts"
import { WarrenError } from "../errors.ts"

export interface Appended {
  readonly seq: string
  readonly envelope: Envelope
  /** True when an event with this id already existed; `envelope` is then the stored one. */
  readonly duplicate: boolean
}

function asEnvelope(value: unknown): Envelope {
  return (typeof value === "string" ? JSON.parse(value) : value) as Envelope
}

/**
 * Records an event and queues it for the broker. Call inside the transaction that makes
 * the state change the event describes, so both commit or neither does.
 *
 * Idempotent on `envelope.id`: a repeat stores nothing and returns the first version.
 * Appends are serialised per project, so `seq` order is commit order within a project.
 */
export async function appendEvent(tx: SQL, envelope: Envelope): Promise<Appended> {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${envelope.projectId}, 0))`
  const inserted = (await tx`
    INSERT INTO event_log
      (id, project_id, type, schema_version, occurred_at, actor_id,
       correlation_id, causation_id, envelope)
    VALUES
      (${envelope.id}, ${envelope.projectId}, ${envelope.type}, ${envelope.schemaVersion},
       ${envelope.time}, ${envelope.actor.id}, ${envelope.correlationId},
       ${envelope.causationId ?? null}, ${JSON.stringify(envelope)}::jsonb)
    ON CONFLICT (id) DO NOTHING
    RETURNING seq`) as { seq: string | number | bigint }[]

  const row = inserted[0]
  if (row !== undefined) {
    const seq = String(row.seq)
    await tx`INSERT INTO outbox (seq) VALUES (${seq})`
    return { seq, envelope, duplicate: false }
  }

  const existing = (await tx`
    SELECT seq, project_id, envelope FROM event_log WHERE id = ${envelope.id}`) as {
    seq: string | number | bigint
    project_id: string
    envelope: unknown
  }[]
  const prior = existing[0]
  if (prior === undefined || prior.project_id !== envelope.projectId) {
    // Same id in another project: don't reveal anything about it.
    throw new WarrenError(409, "event_id_conflict", "event id is already in use")
  }
  return { seq: String(prior.seq), envelope: asEnvelope(prior.envelope), duplicate: true }
}

export interface StoredEvent {
  readonly seq: string
  readonly envelope: Envelope
}

/** Events of a project after `afterSeq`, oldest first. */
export async function listEvents(
  sql: SQL,
  projectId: string,
  afterSeq: string,
  limit: number,
): Promise<StoredEvent[]> {
  const rows = (await sql`
    SELECT seq, envelope FROM event_log
    WHERE project_id = ${projectId} AND seq > ${afterSeq}
    ORDER BY seq LIMIT ${limit}`) as { seq: string | number | bigint; envelope: unknown }[]
  return rows.map((r) => ({ seq: String(r.seq), envelope: asEnvelope(r.envelope) }))
}
