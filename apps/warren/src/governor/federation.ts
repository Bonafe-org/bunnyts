/**
 * Budget federation between Warren nodes (ADR 0020).
 *
 * A federated project keeps its own tasks and usage on this node, but its budgets are
 * owned by the same project on an upstream node. A reservation is taken upstream before
 * it is granted here, so the upstream's hard limits hold across every node that asks it.
 * Usage and closings are forwarded afterwards from a durable queue, at least once; the
 * upstream deduplicates by id.
 */
import type { SQL } from "bun"
import type { Actor } from "../domain/actor.ts"
import { buildEnvelope } from "../domain/envelope.ts"
import { appendEvent } from "../events/publish.ts"
import { type Redacted, reveal } from "../redacted.ts"
import { log } from "../telemetry.ts"
import type { ReservationInput } from "./domain.ts"

type Row = Record<string, unknown>

/** Marks a request as coming from another node, so a node never forwards it again. */
export const HOP_HEADER = "warren-federation-hop"

export interface Upstream {
  readonly baseUrl: string
  /** Token of this node's service actor on the upstream. */
  readonly token: string | Redacted<string>
  readonly timeoutMs?: number
  /** For tests: reach an in-process upstream without a socket. */
  readonly fetch?: (url: string, init: RequestInit) => Promise<Response>
}

interface Answer {
  readonly status: number
  readonly body: unknown
}

/** One request to the upstream. Null when it could not be reached or did not answer in time. */
async function call(up: Upstream, path: string, body: unknown): Promise<Answer | null> {
  const doFetch = up.fetch ?? ((url, init) => fetch(url, init))
  try {
    const res = await doFetch(`${up.baseUrl.replace(/\/$/, "")}${path}`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${reveal(up.token)}`,
        "content-type": "application/json",
        [HOP_HEADER]: "1",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(up.timeoutMs ?? 10_000),
    })
    const text = await res.text()
    let parsed: unknown = null
    try {
      parsed = text === "" ? null : JSON.parse(text)
    } catch {
      // A proxy's HTML error page, for example. The status is what matters.
    }
    return { status: res.status, body: parsed }
  } catch {
    return null
  }
}

/** Worth trying again later: the upstream is down, busy or throttling. */
const transient = (a: Answer | null): boolean =>
  a === null || a.status === 408 || a.status === 429 || a.status >= 500

export async function upstreamOf(sql: SQL, projectId: string): Promise<string | null> {
  const rows = (await sql`
    SELECT upstream_project_id FROM project_upstream WHERE project_id = ${projectId}`) as Row[]
  return rows[0] === undefined ? null : String(rows[0]["upstream_project_id"])
}

/** Points a project at its upstream, or detaches it with `null`. Repeating changes nothing. */
export async function setUpstream(
  sql: SQL,
  projectId: string,
  upstreamProjectId: string | null,
  actor: Actor,
  correlationId: string,
): Promise<void> {
  await sql.begin(async (tx) => {
    const before = (await tx`
      SELECT upstream_project_id FROM project_upstream
      WHERE project_id = ${projectId} FOR UPDATE`) as Row[]
    const previous = before[0] === undefined ? null : String(before[0]["upstream_project_id"])
    if (previous === upstreamProjectId) return
    if (upstreamProjectId === null) {
      await tx`DELETE FROM project_upstream WHERE project_id = ${projectId}`
    } else {
      await tx`
        INSERT INTO project_upstream (project_id, upstream_project_id, set_by)
        VALUES (${projectId}, ${upstreamProjectId}, ${actor.id})
        ON CONFLICT (project_id) DO UPDATE SET
          upstream_project_id = EXCLUDED.upstream_project_id,
          set_by = EXCLUDED.set_by, set_at = now()`
    }
    await appendEvent(
      tx,
      buildEnvelope(
        {
          type: "warren.federation.upstream_set",
          schemaVersion: 1,
          payload: { upstreamProjectId, previous },
        },
        { projectId, actor, correlationId },
      ),
    )
  })
}

export interface FederationStatus {
  readonly upstreamProjectId: string | null
  /** Usage recorded here that the upstream has not confirmed yet. */
  readonly usagePending: number
  /** Usage the upstream refused for good. Its spend is missing from the upstream's totals. */
  readonly usageRejected: number
  /** Reservations closed here that the upstream still holds. */
  readonly closingsPending: number
}

export async function federationStatus(sql: SQL, projectId: string): Promise<FederationStatus> {
  const rows = (await sql`
    SELECT
      (SELECT upstream_project_id FROM project_upstream WHERE project_id = ${projectId}) AS up,
      (SELECT count(*) FROM usage_record
       WHERE project_id = ${projectId} AND upstream_state = 'pending')::int AS pending,
      (SELECT count(*) FROM usage_record
       WHERE project_id = ${projectId} AND upstream_state = 'rejected')::int AS rejected,
      (SELECT count(*) FROM reservation
       WHERE project_id = ${projectId} AND upstream_state = 'closing')::int AS closing`) as Row[]
  const r = rows[0]!
  return {
    upstreamProjectId: r["up"] === null ? null : String(r["up"]),
    usagePending: Number(r["pending"]),
    usageRejected: Number(r["rejected"]),
    closingsPending: Number(r["closing"]),
  }
}

/** Queues a usage record for the upstream if its project has one. Call in the recording transaction. */
export async function queueUsage(tx: SQL, projectId: string, usageId: string): Promise<void> {
  await tx`
    UPDATE usage_record SET upstream_state = 'pending'
    WHERE id = ${usageId}
      AND EXISTS (SELECT 1 FROM project_upstream WHERE project_id = ${projectId})`
}

export type UpstreamReserve =
  | { readonly outcome: "granted" }
  | { readonly outcome: "denied"; readonly denials: unknown }
  | { readonly outcome: "unreachable" }
  | { readonly outcome: "refused"; readonly status: number; readonly code: string }

/**
 * Takes the reservation on the upstream, under the same id. Repeating is safe: the
 * upstream answers a known id with the reservation it already holds.
 */
export async function reserveUpstream(
  up: Upstream,
  upstreamProjectId: string,
  r: ReservationInput,
): Promise<UpstreamReserve> {
  // Tasks are local to a node: the upstream does not know this one's.
  const a = await call(up, `/v1/projects/${upstreamProjectId}/reservations`, {
    id: r.id,
    ...(r.executionId !== undefined && { executionId: r.executionId }),
    ...(r.maxCostMicros !== undefined && { maxCostMicros: r.maxCostMicros }),
    ...(r.currency !== undefined && { currency: r.currency }),
    ...(r.maxTokens !== undefined && { maxTokens: r.maxTokens }),
    ttlSeconds: r.ttlSeconds,
  })
  if (transient(a)) return { outcome: "unreachable" }
  if (a!.status === 200 || a!.status === 201) return { outcome: "granted" }
  const b = (a!.body ?? {}) as { denials?: unknown; error?: { code?: unknown } }
  if (a!.status === 409 && b.denials !== undefined) return { outcome: "denied", denials: b.denials }
  return { outcome: "refused", status: a!.status, code: String(b.error?.code ?? "unknown") }
}

/** Gives back an upstream reservation that was never used here. Best effort: it also expires. */
export async function releaseUpstream(
  up: Upstream,
  upstreamProjectId: string,
  id: string,
): Promise<void> {
  await call(up, `/v1/projects/${upstreamProjectId}/reservations/${id}/release`, {})
}

const BATCH = 100

function usageBody(r: Row): Record<string, unknown> {
  const opt = (k: string, v: unknown) => (v === null || v === undefined ? {} : { [k]: v })
  const providerUsage =
    typeof r["provider_usage"] === "string" ? JSON.parse(r["provider_usage"]) : r["provider_usage"]
  return {
    id: r["id"],
    provider: r["provider_id"],
    model: r["model_id"],
    ...opt("account", r["account"]),
    ...opt("runtime", r["runtime"]),
    ...opt("executionId", r["execution_id"]),
    ...opt("requestId", r["request_id"]),
    // Only when the reservation exists upstream too.
    ...opt("reservationId", r["federated_reservation"]),
    occurredAt: new Date(r["occurred_at"] as string).toISOString(),
    status: r["status"],
    attempt: Number(r["attempt"]),
    ...opt("retryOf", r["retry_of"]),
    inputTokens: Number(r["input_tokens"]),
    outputTokens: Number(r["output_tokens"]),
    cacheReadTokens: Number(r["cache_read_tokens"]),
    cacheWriteTokens: Number(r["cache_write_tokens"]),
    ...(r["reasoning_tokens"] === null ? {} : { reasoningTokens: Number(r["reasoning_tokens"]) }),
    source: r["source"],
    ...(providerUsage === null || providerUsage === undefined ? {} : { providerUsage }),
  }
}

export interface Forwarded {
  readonly usage: number
  readonly closings: number
  readonly rejected: number
  /** True when the upstream could not be reached and the pass stopped early. */
  readonly stalled: boolean
}

/**
 * One pass over both queues: usage first, then the closings whose usage has all gone
 * out, so the upstream never closes a reservation before it knows what was spent.
 * A crash between the upstream's answer and the commit repeats the request next time;
 * the upstream answers the repeat without recording anything twice.
 */
export async function forwardOnce(sql: SQL, up: Upstream): Promise<Forwarded> {
  let usage = 0
  let closings = 0
  let rejected = 0

  const pending = (await sql`
    SELECT u.*, p.upstream_project_id,
           (SELECT r.id FROM reservation r
            WHERE r.id = u.reservation_id AND r.upstream_state IS NOT NULL) AS federated_reservation
    FROM usage_record u JOIN project_upstream p ON p.project_id = u.project_id
    WHERE u.upstream_state = 'pending'
    ORDER BY u.occurred_at, u.id
    LIMIT ${BATCH}`) as Row[]
  for (const row of pending) {
    const a = await call(
      up,
      `/v1/projects/${String(row["upstream_project_id"])}/usage`,
      usageBody(row),
    )
    if (transient(a)) return { usage, closings, rejected, stalled: true }
    const ok = a!.status === 200 || a!.status === 201
    // Sent only if nothing changed meanwhile: a revision sets it back to pending.
    await sql`
      UPDATE usage_record SET upstream_state = ${ok ? "sent" : "rejected"}
      WHERE id = ${String(row["id"])} AND upstream_state = 'pending'
        AND source = ${String(row["source"])}`
    if (ok) usage++
    else {
      rejected++
      log("warn", "upstream refused a usage record", {
        usageId: String(row["id"]),
        status: a!.status,
      })
    }
  }

  const closing = (await sql`
    SELECT r.id, r.state, p.upstream_project_id
    FROM reservation r JOIN project_upstream p ON p.project_id = r.project_id
    WHERE r.upstream_state = 'closing'
      AND NOT EXISTS (SELECT 1 FROM usage_record u
                      WHERE u.reservation_id = r.id AND u.upstream_state = 'pending')
    ORDER BY r.closed_at, r.id
    LIMIT ${BATCH}`) as Row[]
  for (const row of closing) {
    const how = row["state"] === "released" ? "release" : "settle"
    const a = await call(
      up,
      `/v1/projects/${String(row["upstream_project_id"])}/reservations/${String(row["id"])}/${how}`,
      {},
    )
    if (transient(a)) return { usage, closings, rejected, stalled: true }
    // Anything else is final: closed there, or unknown there, which needs no closing.
    await sql`
      UPDATE reservation SET upstream_state = 'closed'
      WHERE id = ${String(row["id"])} AND upstream_state = 'closing'`
    closings++
    if (a!.status !== 200) {
      log("warn", "upstream did not close a reservation", {
        reservationId: String(row["id"]),
        status: a!.status,
      })
    }
  }
  return { usage, closings, rejected, stalled: false }
}

export interface Forwarder extends AsyncDisposable {
  wake(): void
}

/** Runs `forwardOnce` until disposed: after `wake()`, otherwise every `intervalMs`. */
export function startForwarder(sql: SQL, up: Upstream, intervalMs = 2000): Forwarder {
  let stopped = false
  let wakeUp: (() => void) | null = null
  const loop = (async () => {
    while (!stopped) {
      let busy = false
      try {
        const f = await forwardOnce(sql, up)
        busy = !f.stalled && f.usage + f.closings + f.rejected >= BATCH
      } catch (err) {
        log("warn", "forwarding to the upstream failed; will retry", {
          error: (err as Error).name,
        })
      }
      if (busy) continue
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, intervalMs)
        wakeUp = () => {
          clearTimeout(timer)
          resolve()
        }
      })
      wakeUp = null
    }
  })()
  return {
    wake: () => wakeUp?.(),
    async [Symbol.asyncDispose]() {
      stopped = true
      wakeUp?.()
      await loop
    },
  }
}
