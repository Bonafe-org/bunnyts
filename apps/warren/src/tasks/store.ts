/**
 * Task and lease state transitions. Every function is one transaction, is safe to repeat,
 * and records the events that describe what it changed.
 *
 * The rule that makes repeats and stale workers harmless: a worker may only move a task
 * through a lease that is still live and whose fencing token matches. Anything else is
 * refused without changing state.
 */
import type { SQL } from "bun"
import type { Actor } from "../domain/actor.ts"
import { buildEnvelope } from "../domain/envelope.ts"
import {
  NEEDS_APPROVAL,
  type NewTask,
  type Task,
  TaskSession,
  TERMINAL,
  type TaskState,
} from "../domain/task.ts"
import type { Assignment, LeaseRef, Refusal } from "../domain/worker-protocol.ts"
import { WarrenError } from "../errors.ts"
import { appendEvent } from "../events/publish.ts"

type Row = Record<string, unknown>

/** The `warren-system` actor created by migration 0002. */
export const SYSTEM: Actor = {
  id: "00000000-0000-7000-8000-000000000001",
  kind: "service",
  name: "warren-system",
  isAdmin: false,
}

function iso(v: unknown): string | null {
  return v === null || v === undefined ? null : new Date(v as string | Date).toISOString()
}

function parsed<T>(v: unknown): T {
  return (typeof v === "string" ? JSON.parse(v) : v) as T
}

/** A session is shown as it was stored, or not at all if the column holds something else. */
function storedSession(value: unknown): Task["session"] {
  if (value === null || value === undefined) return null
  const session = TaskSession.safeParse(parsed(value))
  return session.success ? session.data : null
}

function toTask(r: Row): Task {
  return {
    id: String(r["id"]),
    projectId: String(r["project_id"]),
    kind: String(r["kind"]),
    input: parsed(r["input"]),
    requiredLabels: r["required_labels"] as string[],
    state: r["state"] as TaskState,
    attempt: Number(r["attempt"]),
    maxAttempts: Number(r["max_attempts"]),
    cancelRequested: r["cancel_requested_at"] !== null,
    result: r["result"] === null ? null : parsed(r["result"]),
    error: (r["error"] as string | null) ?? null,
    correlationId: String(r["correlation_id"]),
    createdBy: String(r["created_by"]),
    createdAt: iso(r["created_at"])!,
    session: storedSession(r["session"]),
    finishedAt: iso(r["finished_at"]),
    decidedBy:
      r["decided_by"] === null || r["decided_by"] === undefined ? null : String(r["decided_by"]),
    decidedAt: iso(r["decided_at"]),
    decisionNote: (r["decision_note"] as string | null) ?? null,
  }
}

/** Appends a `warren.task.*` event attributed to `actor`, inside `tx`. */
async function emit(
  tx: SQL,
  task: Pick<Task, "id" | "projectId" | "correlationId">,
  actor: { id: string; kind: Actor["kind"] },
  type: string,
  payload: Record<string, unknown>,
  context: { leaseId?: string; workerId?: string } = {},
): Promise<void> {
  await appendEvent(
    tx,
    buildEnvelope(
      {
        type: `warren.task.${type}`,
        schemaVersion: 1,
        payload,
        context: { taskId: task.id, ...context },
      },
      { projectId: task.projectId, actor, correlationId: task.correlationId },
    ),
  )
}

export interface Created {
  readonly task: Task
  readonly created: boolean
}

/** Creates a task. A repeat with the same id returns the existing task unchanged. */
export async function createTask(
  sql: SQL,
  projectId: string,
  actor: Actor,
  input: NewTask,
  correlationId: string,
  /** The task whose execution asks. The new one waits for a person, whoever the actor is. */
  parentTaskId?: string,
): Promise<Created> {
  const id = input.id ?? Bun.randomUUIDv7()
  const state = parentTaskId !== undefined || NEEDS_APPROVAL.has(actor.kind) ? "proposed" : "queued"
  return sql.begin(async (tx) => {
    const rows = (await tx`
      INSERT INTO task (id, project_id, kind, input, required_labels, max_attempts,
                        correlation_id, created_by, state, session)
      VALUES (${id}, ${projectId}, ${input.kind}, ${JSON.stringify(input.input)}::jsonb,
              ${tx.array(input.requiredLabels, "TEXT")}, ${input.maxAttempts},
              ${correlationId}, ${actor.id}, ${state},
              ${input.session === undefined ? null : JSON.stringify(input.session)}::jsonb)
      ON CONFLICT (id) DO NOTHING
      RETURNING *`) as Row[]
    const row = rows[0]
    if (row === undefined) {
      const existing = (await tx`SELECT * FROM task WHERE id = ${id}`) as Row[]
      if (existing[0] === undefined || existing[0]["project_id"] !== projectId) {
        throw new WarrenError(409, "task_id_conflict", "task id is already in use")
      }
      // An execution must not read somebody else's task by proposing one with its id.
      if (
        parentTaskId !== undefined &&
        (existing[0]["correlation_id"] !== correlationId || existing[0]["kind"] !== input.kind)
      ) {
        throw new WarrenError(409, "task_id_conflict", "task id is already in use")
      }
      return { task: toTask(existing[0]), created: false }
    }
    const task = toTask(row)
    await emit(tx, task, actor, "created", {
      kind: task.kind,
      requiredLabels: task.requiredLabels,
      proposed: state === "proposed",
      ...(parentTaskId !== undefined && { parentTaskId }),
      ...(task.session !== null && { session: task.session }),
    })
    return { task, created: true }
  })
}

export interface Decided {
  readonly task: Task
  /** False when the decision had already been made and nothing changed. */
  readonly changed: boolean
}

/**
 * A person's decision on a proposed task. Approved: it joins the queue exactly as it was
 * proposed, since a task cannot be edited. Rejected: it ends without ever being offered
 * to a worker. Repeating the same decision changes nothing; the opposite one is refused.
 */
export async function decideTask(
  sql: SQL,
  projectId: string,
  taskId: string,
  actor: Actor,
  decision: "approved" | "rejected",
  note: string | null,
): Promise<Decided> {
  if (actor.kind !== "human") {
    throw new WarrenError(403, "forbidden", "only a person can decide on a proposed task")
  }
  return sql.begin(async (tx) => {
    const rows = (await tx`
      SELECT * FROM task WHERE id = ${taskId} AND project_id = ${projectId} FOR UPDATE`) as Row[]
    if (rows[0] === undefined) throw new WarrenError(404, "not_found", "task not found")
    const task = toTask(rows[0])
    if (task.state !== "proposed") {
      if (task.decidedBy === null) {
        throw new WarrenError(409, "not_proposed", "this task was not waiting for approval")
      }
      const was = task.state === "rejected" ? "rejected" : "approved"
      if (was !== decision) {
        throw new WarrenError(409, "already_decided", `this task was already ${was}`)
      }
      return { task, changed: false }
    }
    const done =
      decision === "approved"
        ? ((await tx`
            UPDATE task SET state = 'queued', decided_by = ${actor.id}, decided_at = now(),
              decision_note = ${note}
            WHERE id = ${taskId} RETURNING *`) as Row[])
        : ((await tx`
            UPDATE task SET state = 'rejected', decided_by = ${actor.id}, decided_at = now(),
              decision_note = ${note}, finished_at = now()
            WHERE id = ${taskId} RETURNING *`) as Row[])
    await emit(tx, task, actor, decision, { proposedBy: task.createdBy, note })
    return { task: toTask(done[0]!), changed: true }
  })
}

/** The task an execution credential was issued for. */
export async function taskOfLease(
  sql: SQL,
  leaseId: string,
): Promise<{ id: string; correlationId: string }> {
  const rows = (await sql`
    SELECT t.id, t.correlation_id FROM lease l JOIN task t ON t.id = l.task_id
    WHERE l.id = ${leaseId}`) as { id: string; correlation_id: string }[]
  if (rows[0] === undefined) throw new WarrenError(403, "forbidden", "this execution is over")
  return { id: rows[0].id, correlationId: rows[0].correlation_id }
}

export async function getTask(sql: SQL, projectId: string, taskId: string): Promise<Task> {
  const rows = (await sql`
    SELECT * FROM task WHERE id = ${taskId} AND project_id = ${projectId}`) as Row[]
  if (rows[0] === undefined) throw new WarrenError(404, "not_found", "task not found")
  return toTask(rows[0])
}

export interface CancelOutcome {
  readonly task: Task
  /** Set when a worker holds the task and must be told to stop. */
  readonly notify: { readonly workerId: string; readonly leaseId: string } | null
}

/**
 * Asks for a task to stop. Queued or still proposed: cancelled at once. Held by a worker: flagged, and the
 * task becomes cancelled when the worker confirms or its lease runs out. Finished: no-op.
 */
export async function requestCancel(
  sql: SQL,
  projectId: string,
  taskId: string,
  actor: Actor,
  reason: Record<string, unknown> = {},
): Promise<CancelOutcome> {
  return sql.begin(async (tx) => {
    const rows = (await tx`
      SELECT * FROM task WHERE id = ${taskId} AND project_id = ${projectId} FOR UPDATE`) as Row[]
    if (rows[0] === undefined) throw new WarrenError(404, "not_found", "task not found")
    const task = toTask(rows[0])
    if (TERMINAL.has(task.state)) return { task, notify: null }
    if (task.state === "queued" || task.state === "proposed") {
      const done = (await tx`
        UPDATE task SET state = 'cancelled', cancel_requested_at = now(), finished_at = now()
        WHERE id = ${taskId} RETURNING *`) as Row[]
      await emit(tx, task, actor, "cancelled", { by: "request", ...reason })
      return { task: toTask(done[0]!), notify: null }
    }
    const lease = (await tx`
      SELECT id, worker_id FROM lease WHERE task_id = ${taskId} AND ended_at IS NULL`) as Row[]
    if (task.cancelRequested) {
      const l = lease[0]
      return {
        task,
        notify: l ? { workerId: String(l["worker_id"]), leaseId: String(l["id"]) } : null,
      }
    }
    const flagged = (await tx`
      UPDATE task SET cancel_requested_at = now() WHERE id = ${taskId} RETURNING *`) as Row[]
    await emit(tx, task, actor, "cancel_requested", reason)
    const l = lease[0]
    return {
      task: toTask(flagged[0]!),
      notify: l ? { workerId: String(l["worker_id"]), leaseId: String(l["id"]) } : null,
    }
  })
}

export interface WorkerSession {
  readonly workerId: string
  readonly sessionId: string
}

/** Records a worker connection. The newest session wins; older ones become stale. */
/**
 * Records a worker connection event in every project the worker belongs to: a worker
 * serves all of them, and each project's log only shows what its members may see.
 */
async function emitWorker(
  tx: SQL,
  workerId: string,
  type: "connected" | "disconnected",
  payload: Record<string, unknown>,
): Promise<number> {
  const projects = (await tx`
    SELECT project_id FROM membership WHERE actor_id = ${workerId} ORDER BY project_id`) as Row[]
  const correlationId = Bun.randomUUIDv7()
  for (const p of projects) {
    await appendEvent(
      tx,
      buildEnvelope(
        { type: `warren.worker.${type}`, schemaVersion: 1, payload, context: { workerId } },
        {
          projectId: String(p["project_id"]),
          actor: { id: workerId, kind: "worker" },
          correlationId,
        },
      ),
    )
  }
  return projects.length
}

/** Marks a worker online. Returns how many events were recorded. */
export async function registerWorker(
  sql: SQL,
  workerId: string,
  sessionId: string,
  labels: readonly string[],
  slots: number,
): Promise<number> {
  return sql.begin(async (tx) => {
    const before = (await tx`
      SELECT status, session_id FROM worker WHERE actor_id = ${workerId} FOR UPDATE`) as Row[]
    await tx`
      INSERT INTO worker (actor_id, labels, slots, status, session_id, connected_at, last_seen_at)
      VALUES (${workerId}, ${tx.array([...labels], "TEXT")}, ${slots}, 'online', ${sessionId},
              now(), now())
      ON CONFLICT (actor_id) DO UPDATE SET
        labels = EXCLUDED.labels, slots = EXCLUDED.slots, status = 'online',
        session_id = EXCLUDED.session_id, connected_at = now(), last_seen_at = now()`
    // A session still marked online is being replaced: its own close records nothing.
    const replaced = before[0]?.["status"] === "online" ? String(before[0]["session_id"]) : null
    return emitWorker(tx, workerId, "connected", {
      sessionId,
      labels: [...labels],
      slots,
      replacedSessionId: replaced,
    })
  })
}

/**
 * Marks a worker offline, unless a newer session has already replaced this one.
 * Returns how many events were recorded.
 */
export async function disconnectWorker(
  sql: SQL,
  s: WorkerSession,
  reason: string,
): Promise<number> {
  return sql.begin(async (tx) => {
    const rows = (await tx`
      UPDATE worker SET status = 'offline', last_seen_at = now()
      WHERE actor_id = ${s.workerId} AND session_id = ${s.sessionId} AND status = 'online'
      RETURNING 1`) as Row[]
    if (rows.length === 0) return 0
    return emitWorker(tx, s.workerId, "disconnected", { sessionId: s.sessionId, reason })
  })
}

export interface Reconciled {
  readonly keep: string[]
  readonly abort: string[]
  /** How many tasks went back to the queue because the worker no longer has them. */
  readonly released: number
}

/**
 * Compares what a reconnecting worker says it holds with what the control plane has.
 * - Claimed and still live with a matching token: kept, and its expiry is extended.
 * - Claimed but not live any more: the worker must abort it.
 * - Live here but not claimed (the worker lost it, e.g. it restarted): released and
 *   requeued now instead of waiting for the lease to expire.
 */
export async function reconcile(
  sql: SQL,
  workerId: string,
  claimed: readonly LeaseRef[],
  leaseTtlMs: number,
): Promise<Reconciled> {
  return sql.begin(async (tx) => {
    const live = (await tx`
      SELECT l.id, l.fencing, l.task_id FROM lease l
      WHERE l.worker_id = ${workerId} AND l.ended_at IS NULL AND l.expires_at > now()
      FOR UPDATE`) as Row[]
    const liveById = new Map(live.map((l) => [String(l["id"]), l]))
    const keep: string[] = []
    const abort: string[] = []
    for (const c of claimed) {
      const l = liveById.get(c.leaseId)
      if (l !== undefined && Number(l["fencing"]) === c.fencing) keep.push(c.leaseId)
      else abort.push(c.leaseId)
    }
    if (keep.length > 0) {
      await tx`
        UPDATE lease SET expires_at = now() + ${leaseTtlMs} * interval '1 millisecond'
        WHERE id = ANY(${tx.array(keep, "UUID")})`
    }
    let released = 0
    for (const l of live) {
      if (keep.includes(String(l["id"]))) continue
      await endLease(tx, String(l["id"]), "released", workerId)
      released++
    }
    return { keep, abort, released }
  })
}

/**
 * Ends a live lease that did not finish its task and decides what the task becomes:
 * cancelled if a cancel was requested, queued again if attempts remain, failed otherwise.
 */
async function endLease(
  tx: SQL,
  leaseId: string,
  reason: "expired" | "released" | "failed",
  workerId: string,
  error?: string,
  retryable = true,
): Promise<void> {
  const ended = (await tx`
    UPDATE lease SET ended_at = now(), end_reason = ${reason}
    WHERE id = ${leaseId} AND ended_at IS NULL RETURNING task_id`) as Row[]
  if (ended[0] === undefined) return
  const rows =
    (await tx`SELECT * FROM task WHERE id = ${String(ended[0]["task_id"])} FOR UPDATE`) as Row[]
  const task = toTask(rows[0]!)
  const system = SYSTEM
  const worker = { id: workerId, kind: "worker" as const }
  const ctx = { leaseId, workerId }
  if (reason !== "failed") {
    await emit(tx, task, system, `lease_${reason}`, { attempt: task.attempt }, ctx)
  }
  if (task.cancelRequested) {
    await tx`UPDATE task SET state = 'cancelled', finished_at = now() WHERE id = ${task.id}`
    await emit(tx, task, system, "cancelled", { by: `lease_${reason}` }, ctx)
  } else if (retryable && task.attempt < task.maxAttempts) {
    await tx`UPDATE task SET state = 'queued' WHERE id = ${task.id}`
    await emit(tx, task, system, "requeued", { attempt: task.attempt, reason }, ctx)
  } else {
    const message = error ?? `lease ${reason} on final attempt`
    await tx`
      UPDATE task SET state = 'failed', error = ${message}, finished_at = now()
      WHERE id = ${task.id}`
    await emit(
      tx,
      task,
      reason === "failed" ? worker : system,
      "failed",
      { attempt: task.attempt, error: message },
      ctx,
    )
  }
}

/**
 * Gives the oldest eligible queued task to a worker, or returns null. Eligible: in a
 * project the worker belongs to, with labels the worker has. Concurrent callers never
 * receive the same task.
 */
export async function claimNext(
  sql: SQL,
  s: WorkerSession,
  leaseTtlMs: number,
): Promise<Omit<Assignment, "credential"> | null> {
  return sql.begin(async (tx) => {
    // The session check keeps a replaced connection from taking new work.
    const rows = (await tx`
      UPDATE task SET state = 'leased', attempt = attempt + 1
      WHERE id = (
        SELECT t.id FROM task t
        JOIN membership m ON m.project_id = t.project_id AND m.actor_id = ${s.workerId}
        JOIN worker w ON w.actor_id = m.actor_id AND w.session_id = ${s.sessionId}
        WHERE t.state = 'queued' AND t.required_labels <@ w.labels
        ORDER BY t.created_at, t.id
        LIMIT 1
        FOR UPDATE OF t SKIP LOCKED)
      RETURNING *`) as Row[]
    if (rows[0] === undefined) return null
    const task = toTask(rows[0])
    const leaseId = Bun.randomUUIDv7()
    const lease = (await tx`
      INSERT INTO lease (id, task_id, worker_id, fencing, expires_at)
      VALUES (${leaseId}, ${task.id}, ${s.workerId}, ${task.attempt},
              now() + ${leaseTtlMs} * interval '1 millisecond')
      RETURNING expires_at`) as Row[]
    await emit(
      tx,
      task,
      { id: s.workerId, kind: "worker" },
      "leased",
      // The worker's connection, so a viewer can tell which session ran the attempt.
      { attempt: task.attempt, sessionId: s.sessionId },
      { leaseId, workerId: s.workerId },
    )
    return {
      leaseId,
      fencing: task.attempt,
      expiresAt: iso(lease[0]!["expires_at"])!,
      task: {
        id: task.id,
        projectId: task.projectId,
        kind: task.kind,
        input: task.input,
        correlationId: task.correlationId,
      },
    }
  })
}

/** Extends the worker's live leases. Returns the ids it named that are not live: abort those. */
export async function heartbeat(
  sql: SQL,
  s: WorkerSession,
  leaseIds: readonly string[],
  leaseTtlMs: number,
): Promise<string[]> {
  return sql.begin(async (tx) => {
    await tx`
      UPDATE worker SET last_seen_at = now()
      WHERE actor_id = ${s.workerId} AND session_id = ${s.sessionId}`
    if (leaseIds.length === 0) return []
    const renewed = (await tx`
      UPDATE lease SET expires_at = now() + ${leaseTtlMs} * interval '1 millisecond'
      WHERE id = ANY(${tx.array([...leaseIds], "UUID")}) AND worker_id = ${s.workerId}
        AND ended_at IS NULL AND expires_at > now()
      RETURNING id`) as Row[]
    const ok = new Set(renewed.map((r) => String(r["id"])))
    return leaseIds.filter((id) => !ok.has(id))
  })
}

export type Report =
  | { readonly t: "started" }
  | {
      readonly t: "progress"
      readonly message?: string | undefined
      readonly percent?: number | undefined
    }
  | { readonly t: "complete"; readonly result: Record<string, unknown> }
  | { readonly t: "fail"; readonly error: string; readonly retryable: boolean }
  | { readonly t: "cancelled" }

export type ReportOutcome =
  | { readonly ok: true; readonly freedSlot: boolean }
  | { readonly ok: false; readonly reason: Refusal }

const END_REASON = { complete: "completed", fail: "failed", cancelled: "cancelled" } as const

/**
 * Applies something a worker says about a lease.
 *
 * Accepted only while the lease is live, owned by this worker and the fencing token
 * matches. Repeating a report that already took effect is accepted and changes nothing,
 * so a worker that lost the acknowledgement can simply send it again.
 */
export async function report(
  sql: SQL,
  workerId: string,
  ref: LeaseRef,
  r: Report,
): Promise<ReportOutcome> {
  return sql.begin(async (tx): Promise<ReportOutcome> => {
    const leases = (await tx`
      SELECT l.*, (l.expires_at > now()) AS in_time FROM lease l
      WHERE l.id = ${ref.leaseId} FOR UPDATE`) as Row[]
    const lease = leases[0]
    if (lease === undefined || lease["worker_id"] !== workerId) {
      return { ok: false, reason: "unknown_lease" }
    }
    if (Number(lease["fencing"]) !== ref.fencing) return { ok: false, reason: "stale_lease" }
    const rows =
      (await tx`SELECT * FROM task WHERE id = ${String(lease["task_id"])} FOR UPDATE`) as Row[]
    const task = toTask(rows[0]!)
    const worker = { id: workerId, kind: "worker" as const }
    const ctx = { leaseId: ref.leaseId, workerId }

    if (lease["ended_at"] !== null) {
      // Already ended. Fine if this report is what ended it; stale otherwise.
      const same =
        r.t in END_REASON && lease["end_reason"] === END_REASON[r.t as keyof typeof END_REASON]
      return same ? { ok: true, freedSlot: false } : { ok: false, reason: "stale_lease" }
    }
    if (lease["in_time"] !== true) return { ok: false, reason: "stale_lease" }

    switch (r.t) {
      case "started":
        if (task.state === "leased") {
          await tx`UPDATE task SET state = 'running' WHERE id = ${task.id}`
          await emit(tx, task, worker, "started", { attempt: task.attempt }, ctx)
        }
        return { ok: true, freedSlot: false }
      case "progress":
        await emit(
          tx,
          task,
          worker,
          "progress",
          {
            ...(r.message !== undefined && { message: r.message }),
            ...(r.percent !== undefined && { percent: r.percent }),
          },
          ctx,
        )
        return { ok: true, freedSlot: false }
      case "complete":
        await tx`UPDATE lease SET ended_at = now(), end_reason = 'completed' WHERE id = ${ref.leaseId}`
        await tx`
          UPDATE task SET state = 'succeeded', result = ${JSON.stringify(r.result)}::jsonb,
                          finished_at = now()
          WHERE id = ${task.id}`
        await emit(tx, task, worker, "succeeded", { attempt: task.attempt }, ctx)
        return { ok: true, freedSlot: true }
      case "fail":
        await endLease(tx, ref.leaseId, "failed", workerId, r.error, r.retryable)
        return { ok: true, freedSlot: true }
      case "cancelled":
        // A worker cannot cancel on its own; that would be a silent way to drop work.
        if (!task.cancelRequested) return { ok: false, reason: "invalid" }
        await tx`UPDATE lease SET ended_at = now(), end_reason = 'cancelled' WHERE id = ${ref.leaseId}`
        await tx`UPDATE task SET state = 'cancelled', finished_at = now() WHERE id = ${task.id}`
        await emit(tx, task, worker, "cancelled", { by: "worker" }, ctx)
        return { ok: true, freedSlot: true }
    }
  })
}

/** Ends every lease past its expiry. Returns how many, so the caller can dispatch again. */
export async function expireLeases(sql: SQL): Promise<number> {
  return sql.begin(async (tx) => {
    const due = (await tx`
      SELECT id, worker_id FROM lease
      WHERE ended_at IS NULL AND expires_at <= now()
      ORDER BY expires_at LIMIT 100
      FOR UPDATE SKIP LOCKED`) as Row[]
    // Leases of several projects end here. Their logs are locked in one fixed order,
    // the same one a connecting worker uses, so the two cannot wait on each other.
    if (due.length > 0) {
      await tx`
        SELECT pg_advisory_xact_lock(hashtextextended(p::text, 0))
        FROM (SELECT DISTINCT t.project_id AS p FROM lease l JOIN task t ON t.id = l.task_id
              WHERE l.id IN ${tx(due.map((l) => String(l["id"])))} ORDER BY 1) x`
    }
    for (const l of due) await endLease(tx, String(l["id"]), "expired", String(l["worker_id"]))
    return due.length
  })
}

export interface WorkerView {
  readonly id: string
  readonly name: string
  readonly status: "online" | "offline"
  readonly labels: readonly string[]
  readonly slots: number
  readonly activeLeases: number
  readonly lastSeenAt: string | null
}

/** Workers that are members of a project, with their health. */
export async function listWorkers(sql: SQL, projectId: string): Promise<WorkerView[]> {
  const rows = (await sql`
    SELECT a.id, a.name, w.status, w.labels, w.slots, w.last_seen_at,
           (SELECT count(*)::int FROM lease l
            WHERE l.worker_id = a.id AND l.ended_at IS NULL) AS active
    FROM membership m
    JOIN actor a ON a.id = m.actor_id AND a.kind = 'worker'
    LEFT JOIN worker w ON w.actor_id = a.id
    WHERE m.project_id = ${projectId}
    ORDER BY a.name`) as Row[]
  return rows.map((r) => ({
    id: String(r["id"]),
    name: String(r["name"]),
    status: (r["status"] as "online" | "offline" | null) ?? "offline",
    labels: (r["labels"] as string[] | null) ?? [],
    slots: Number(r["slots"] ?? 1),
    activeLeases: Number(r["active"]),
    lastSeenAt: iso(r["last_seen_at"]),
  }))
}
