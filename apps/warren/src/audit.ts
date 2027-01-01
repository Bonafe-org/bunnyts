/** The identity audit trail: who created, disabled or re-credentialed which actor. */
import type { SQL } from "bun"

export type AuditAction =
  "actor.created" | "actor.disabled" | "token.issued" | "tokens.revoked" | "github.linked"

export interface AuditEntry {
  readonly action: AuditAction
  /** Who did it; null when the server did it at start. */
  readonly by: string | null
  /** Whose identity changed. */
  readonly actorId: string
  readonly detail?: Record<string, unknown>
  readonly correlationId?: string
}

export interface AuditRecord {
  readonly seq: string
  readonly action: AuditAction
  readonly by: string | null
  readonly actorId: string
  readonly detail: Record<string, unknown>
  readonly correlationId: string | null
  readonly recordedAt: string
}

/**
 * Enough of a token's hash to tell two tokens of an actor apart in the trail. It is not
 * a credential: authentication needs the token, and lookup needs the whole hash.
 */
export function tokenFingerprint(tokenSha256: string): string {
  return tokenSha256.slice(0, 12)
}

/** Call inside the transaction that makes the change, so both commit or neither does. */
export async function recordAudit(tx: SQL, entry: AuditEntry): Promise<void> {
  await tx`
    INSERT INTO identity_audit (action, by_actor_id, actor_id, detail, correlation_id)
    VALUES (${entry.action}, ${entry.by}, ${entry.actorId},
            ${JSON.stringify(entry.detail ?? {})}::jsonb, ${entry.correlationId ?? null})`
}

/** Records after `afterSeq`, oldest first; optionally only those about one actor. */
export async function listAudit(
  sql: SQL,
  afterSeq: string,
  limit: number,
  actorId?: string,
): Promise<AuditRecord[]> {
  const rows = (await sql`
    SELECT seq, action, by_actor_id, actor_id, detail, correlation_id, recorded_at
    FROM identity_audit
    WHERE seq > ${afterSeq} AND (${actorId ?? null}::uuid IS NULL OR actor_id = ${actorId ?? null})
    ORDER BY seq LIMIT ${limit}`) as {
    seq: string | number | bigint
    action: AuditAction
    by_actor_id: string | null
    actor_id: string
    detail: unknown
    correlation_id: string | null
    recorded_at: string | Date
  }[]
  return rows.map((r) => ({
    seq: String(r.seq),
    action: r.action,
    by: r.by_actor_id,
    actorId: r.actor_id,
    detail: (typeof r.detail === "string" ? JSON.parse(r.detail) : r.detail) as Record<
      string,
      unknown
    >,
    correlationId: r.correlation_id,
    recordedAt: new Date(r.recorded_at).toISOString(),
  }))
}
