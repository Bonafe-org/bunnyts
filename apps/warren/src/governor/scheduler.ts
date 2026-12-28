/**
 * Admission of model calls against what a provider allows.
 *
 * Callers ask before each model call. Warren answers "go" or "wait this long", from a
 * sliding one-minute window of what it has admitted. It paces callers that ask; it
 * cannot see or stop calls that do not, and its picture of the provider's limits is
 * only as good as the numbers an operator entered.
 */
import type { SQL } from "bun"
import type { Actor } from "../domain/actor.ts"
import { buildEnvelope } from "../domain/envelope.ts"
import { WarrenError } from "../errors.ts"
import { appendEvent } from "../events/publish.ts"
import type { AdmissionFinish, AdmissionInput, Priority, ProviderLimitInput } from "./domain.ts"

type Row = Record<string, unknown>
const n = (v: unknown): number => Number(v ?? 0)
const opt = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v))

const WINDOW_MS = 60_000
/**
 * Share of each limit a priority class may fill. Lower classes stop first, which leaves
 * room for higher ones without a queue.
 */
export const HEADROOM: Readonly<Record<Priority, number>> = {
  critical: 1,
  high: 0.95,
  normal: 0.85,
  low: 0.7,
  background: 0.5,
}
/** Backoff when the provider signals a rate limit without saying how long to wait. */
const backoffMs = (consecutive: number): number =>
  Math.min(60_000, 1000 * 2 ** Math.min(consecutive, 6))
/** Spreads waiting callers out so they do not all return at the same instant. */
const jitter = (ms: number): number => Math.ceil(ms * (1 + Math.random() * 0.25))

export interface ProviderLimit {
  readonly provider: string
  readonly model: string
  readonly requestsPerMinute: number | null
  readonly inputTokensPerMinute: number | null
  readonly outputTokensPerMinute: number | null
  readonly maxConcurrent: number | null
  readonly confidence: string
  readonly sourceNote: string
  readonly cooldownUntil: string | null
}

function toLimit(r: Row): ProviderLimit {
  return {
    provider: String(r["provider_id"]),
    model: String(r["model_id"]),
    requestsPerMinute: opt(r["requests_per_minute"]),
    inputTokensPerMinute: opt(r["input_tokens_per_minute"]),
    outputTokensPerMinute: opt(r["output_tokens_per_minute"]),
    maxConcurrent: opt(r["max_concurrent"]),
    confidence: String(r["confidence"]),
    sourceNote: String(r["source_note"]),
    cooldownUntil:
      r["cooldown_until"] === null ? null : new Date(r["cooldown_until"] as string).toISOString(),
  }
}

/** Sets the limits for a provider (`model` = "*") or for one of its models. */
export async function putProviderLimit(
  sql: SQL,
  provider: string,
  model: string,
  l: ProviderLimitInput,
  actor: Actor,
): Promise<ProviderLimit> {
  const known = await sql`SELECT 1 FROM provider WHERE id = ${provider}`
  if (known.length === 0)
    throw new WarrenError(422, "unknown_provider", "provider is not registered")
  const rows = (await sql`
    INSERT INTO provider_limit (provider_id, model_id, requests_per_minute, input_tokens_per_minute,
                                output_tokens_per_minute, max_concurrent, confidence, source_note, updated_by)
    VALUES (${provider}, ${model}, ${l.requestsPerMinute ?? null}, ${l.inputTokensPerMinute ?? null},
            ${l.outputTokensPerMinute ?? null}, ${l.maxConcurrent ?? null}, ${l.confidence},
            ${l.sourceNote}, ${actor.id})
    ON CONFLICT (provider_id, model_id) DO UPDATE SET
      requests_per_minute = EXCLUDED.requests_per_minute,
      input_tokens_per_minute = EXCLUDED.input_tokens_per_minute,
      output_tokens_per_minute = EXCLUDED.output_tokens_per_minute,
      max_concurrent = EXCLUDED.max_concurrent, confidence = EXCLUDED.confidence,
      source_note = EXCLUDED.source_note, updated_by = EXCLUDED.updated_by, updated_at = now()
    RETURNING *`) as Row[]
  return toLimit(rows[0]!)
}

export interface Capacity extends ProviderLimit {
  /** Admitted in the last minute. */
  readonly requests: number
  readonly inputTokens: number
  readonly outputTokens: number
  readonly inFlight: number
}

async function windowOf(
  tx: SQL,
  provider: string,
  limitModel: string,
): Promise<Omit<Capacity, keyof ProviderLimit> & { oldestMs: number | null }> {
  const rows = (await tx`
    SELECT count(*) AS requests,
           coalesce(sum(input_tokens), 0) AS input,
           coalesce(sum(output_tokens), 0) AS output,
           count(*) FILTER (WHERE finished_at IS NULL AND expires_at > now()) AS in_flight,
           extract(epoch FROM (now() - min(admitted_at))) * 1000 AS oldest_ms
    FROM admission
    WHERE provider_id = ${provider} AND limit_model = ${limitModel}
      AND (admitted_at > now() - interval '60 seconds'
           OR (finished_at IS NULL AND expires_at > now()))`) as Row[]
  const r = rows[0]!
  return {
    requests: n(r["requests"]),
    inputTokens: n(r["input"]),
    outputTokens: n(r["output"]),
    inFlight: n(r["in_flight"]),
    oldestMs: opt(r["oldest_ms"]),
  }
}

export async function listCapacity(sql: SQL, provider: string): Promise<Capacity[]> {
  return sql.begin(async (tx) => {
    const rows =
      (await tx`SELECT * FROM provider_limit WHERE provider_id = ${provider} ORDER BY model_id`) as Row[]
    const out: Capacity[] = []
    for (const r of rows) {
      const { oldestMs: _, ...w } = await windowOf(tx, provider, String(r["model_id"]))
      out.push({ ...toLimit(r), ...w })
    }
    return out
  })
}

/** The task a call belongs to, when the caller holds an execution credential. */
async function taskContext(tx: SQL, actor: Actor): Promise<Record<string, string>> {
  if (actor.execution === undefined) return {}
  const rows = (await tx`SELECT task_id FROM lease WHERE id = ${actor.execution.leaseId}`) as Row[]
  return rows[0] === undefined
    ? {}
    : { taskId: String(rows[0]["task_id"]), leaseId: actor.execution.leaseId }
}

async function emitAdmission(
  tx: SQL,
  type: "admitted" | "deferred" | "finished",
  projectId: string,
  actor: { id: string; kind: Actor["kind"] },
  correlationId: string | undefined,
  context: Record<string, string>,
  payload: Record<string, unknown>,
): Promise<void> {
  await appendEvent(
    tx,
    buildEnvelope(
      { type: `warren.admission.${type}`, schemaVersion: 1, payload, context },
      { projectId, actor, ...(correlationId !== undefined && { correlationId }) },
    ),
  )
}

export type AdmitOutcome =
  | { readonly admitted: true; readonly limited: boolean }
  | { readonly admitted: false; readonly retryAfterMs: number; readonly reason: string }

/**
 * Asks to make one model call now. Requests for the same provider and model are
 * serialised on the limit row, so the window cannot be overfilled by a race.
 */
export async function admit(
  sql: SQL,
  provider: string,
  actor: Actor,
  a: AdmissionInput,
  correlationId?: string,
): Promise<AdmitOutcome> {
  return sql.begin(async (tx): Promise<AdmitOutcome> => {
    const context = await taskContext(tx, actor)
    const call = {
      admissionId: a.id,
      provider,
      model: a.model,
      priority: a.priority,
      estimatedInputTokens: a.estimatedInputTokens,
      estimatedOutputTokens: a.estimatedOutputTokens,
    }
    // Every decision is recorded, so a repeated "wait" is one event per time it was asked.
    const admitted = async (limited: boolean): Promise<AdmitOutcome> => {
      await emitAdmission(tx, "admitted", a.projectId, actor, correlationId, context, {
        ...call,
        limited,
      })
      return { admitted: true, limited }
    }
    const deferred = async (retryAfterMs: number, reason: string): Promise<AdmitOutcome> => {
      await emitAdmission(tx, "deferred", a.projectId, actor, correlationId, context, {
        ...call,
        reason,
        retryAfterMs,
      })
      return { admitted: false, retryAfterMs, reason }
    }
    const prior = (await tx`SELECT actor_id FROM admission WHERE id = ${a.id}`) as Row[]
    if (prior[0] !== undefined) {
      if (prior[0]["actor_id"] !== actor.id) {
        throw new WarrenError(409, "admission_id_conflict", "admission id is already in use")
      }
      return { admitted: true, limited: true }
    }
    // The model's own limits if it has them, otherwise the provider-wide ones.
    const limits = (await tx`
      SELECT * FROM provider_limit
      WHERE provider_id = ${provider} AND model_id IN (${a.model}, '*')
      ORDER BY (model_id = '*')
      LIMIT 1
      FOR UPDATE`) as Row[]
    const row = limits[0]
    const insert = (limitModel: string): Promise<unknown> => tx`
      INSERT INTO admission (id, provider_id, model_id, limit_model, project_id, actor_id, priority,
                             input_tokens, output_tokens, expires_at)
      VALUES (${a.id}, ${provider}, ${a.model}, ${limitModel}, ${a.projectId}, ${actor.id},
              ${a.priority}, ${a.estimatedInputTokens}, ${a.estimatedOutputTokens},
              now() + ${a.ttlSeconds} * interval '1 second')`
    if (row === undefined) {
      // Nothing is known about this provider's limits, so nothing is enforced.
      await insert(a.model)
      return admitted(false)
    }
    const limit = toLimit(row)
    if (limit.cooldownUntil !== null) {
      const left = new Date(limit.cooldownUntil).getTime() - Date.now()
      if (left > 0) return deferred(jitter(left), "provider_cooldown")
    }
    const w = await windowOf(tx, provider, limit.model)
    const share = HEADROOM[a.priority]
    const untilRoom = jitter(Math.max(250, WINDOW_MS - (w.oldestMs ?? WINDOW_MS)))
    const checks: [string, number | null, number, number][] = [
      ["requests_per_minute", limit.requestsPerMinute, w.requests, 1],
      [
        "input_tokens_per_minute",
        limit.inputTokensPerMinute,
        w.inputTokens,
        a.estimatedInputTokens,
      ],
      [
        "output_tokens_per_minute",
        limit.outputTokensPerMinute,
        w.outputTokens,
        a.estimatedOutputTokens,
      ],
    ]
    for (const [reason, max, used, asked] of checks) {
      if (max !== null && used + asked > max * share) return deferred(untilRoom, reason)
    }
    if (
      limit.maxConcurrent !== null &&
      w.inFlight + 1 > Math.max(1, Math.floor(limit.maxConcurrent * share))
    ) {
      return deferred(jitter(500), "max_concurrent")
    }
    await insert(limit.model)
    return admitted(true)
  })
}

/**
 * Records how an admitted call ended. Real token counts replace the estimates. A rate
 * limit from the provider closes the gate for everyone until it has passed.
 */
export async function finishAdmission(
  sql: SQL,
  id: string,
  actor: Actor,
  f: AdmissionFinish,
  correlationId?: string,
): Promise<{ cooldownMs: number }> {
  return sql.begin(async (tx) => {
    const rows = (await tx`SELECT * FROM admission WHERE id = ${id} FOR UPDATE`) as Row[]
    const adm = rows[0]
    if (adm === undefined) throw new WarrenError(404, "not_found", "admission not found")
    if (adm["actor_id"] !== actor.id) throw new WarrenError(403, "forbidden", "not your admission")
    if (adm["finished_at"] !== null) return { cooldownMs: 0 }
    await tx`
      UPDATE admission SET finished_at = now(), outcome = ${f.outcome},
        input_tokens = ${f.inputTokens ?? n(adm["input_tokens"])},
        output_tokens = ${f.outputTokens ?? n(adm["output_tokens"])}
      WHERE id = ${id}`
    const key = tx`provider_id = ${String(adm["provider_id"])} AND model_id = ${String(adm["limit_model"])}`
    let cooldownMs = 0
    if (f.outcome === "rate_limited") {
      const cur =
        (await tx`SELECT consecutive_rate_limits FROM provider_limit WHERE ${key} FOR UPDATE`) as Row[]
      if (cur[0] !== undefined) {
        cooldownMs = f.retryAfterMs ?? backoffMs(n(cur[0]["consecutive_rate_limits"]))
        await tx`
          UPDATE provider_limit SET
            consecutive_rate_limits = consecutive_rate_limits + 1,
            cooldown_until = greatest(coalesce(cooldown_until, now()),
                                      now() + ${cooldownMs} * interval '1 millisecond')
          WHERE ${key}`
      }
    } else if (f.outcome === "ok") {
      await tx`UPDATE provider_limit SET consecutive_rate_limits = 0 WHERE ${key} AND consecutive_rate_limits > 0`
    }
    await emitAdmission(
      tx,
      "finished",
      String(adm["project_id"]),
      actor,
      correlationId,
      await taskContext(tx, actor),
      {
        admissionId: id,
        provider: String(adm["provider_id"]),
        model: String(adm["model_id"]),
        outcome: f.outcome,
        inputTokens: f.inputTokens ?? n(adm["input_tokens"]),
        outputTokens: f.outputTokens ?? n(adm["output_tokens"]),
        cooldownMs,
      },
    )
    return { cooldownMs }
  })
}

/** Removes admissions that no longer affect any window. Safe to run at any time. */
export async function pruneAdmissions(sql: SQL): Promise<number> {
  const rows = (await sql`
    DELETE FROM admission
    WHERE admitted_at < now() - interval '10 minutes' AND (finished_at IS NOT NULL OR expires_at < now())
    RETURNING 1`) as Row[]
  return rows.length
}
