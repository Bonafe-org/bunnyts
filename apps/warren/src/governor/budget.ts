/**
 * Budgets and reservations. A reservation sets capacity aside before an execution
 * spends, so concurrent agents cannot each spend the same remaining budget.
 *
 * This is cooperative enforcement: it stops executions that ask first. A model call made
 * without a reservation is not stopped here, and estimates are not bills, so a hard
 * limit bounds what Warren authorizes, not what a provider charges.
 */
import type { SQL } from "bun"
import type { Actor } from "../domain/actor.ts"
import { buildEnvelope } from "../domain/envelope.ts"
import { WarrenError } from "../errors.ts"
import { appendEvent } from "../events/publish.ts"
import type { BudgetInput, ReservationInput } from "./domain.ts"

type Row = Record<string, unknown>
const n = (v: unknown): number => Number(v ?? 0)

export interface Budget {
  readonly id: string
  readonly scope: "project" | "agent" | "task"
  readonly scopeRef: string | null
  readonly window: "day" | "week" | "month" | "total"
  readonly metric: "cost" | "tokens"
  readonly currency: string | null
  readonly softLimit: number | null
  readonly hardLimit: number
}

export interface BudgetStatus extends Budget {
  /** Start of the current window, or null for `total`. */
  readonly windowStart: string | null
  /** Consumption recorded in the window, outside open reservations. */
  readonly used: number
  /** Set aside by open reservations. */
  readonly reserved: number
  readonly remaining: number
  /**
   * Requests in scope that have no cost estimate. For a cost budget their spend is
   * missing from `used`, so the real figure is higher by an unknown amount.
   */
  readonly unpricedRequests: number
}

function toBudget(r: Row): Budget {
  return {
    id: String(r["id"]),
    scope: r["scope"] as Budget["scope"],
    scopeRef: (r["scope_ref"] as string | null) ?? null,
    window: r["time_window"] as Budget["window"],
    metric: r["metric"] as Budget["metric"],
    currency: (r["currency"] as string | null) ?? null,
    softLimit: r["soft_limit"] === null ? null : n(r["soft_limit"]),
    hardLimit: n(r["hard_limit"]),
  }
}

/** Creates or changes a budget. Repeating the same content changes nothing. */
export async function putBudget(
  sql: SQL,
  projectId: string,
  id: string,
  b: BudgetInput,
  actor: Actor,
  correlationId: string,
): Promise<Budget> {
  return sql.begin(async (tx) => {
    if (b.scope === "agent") {
      const m = await tx`
        SELECT 1 FROM membership WHERE project_id = ${projectId} AND actor_id = ${b.scopeRef!}`
      if (m.length === 0)
        throw new WarrenError(422, "unknown_agent", "agent is not in this project")
    }
    if (b.scope === "task") {
      const t = await tx`SELECT 1 FROM task WHERE id = ${b.scopeRef!} AND project_id = ${projectId}`
      if (t.length === 0) throw new WarrenError(422, "unknown_task", "task is not in this project")
    }
    const before = (await tx`SELECT * FROM budget WHERE id = ${id} FOR UPDATE`) as Row[]
    if (before[0] !== undefined && before[0]["project_id"] !== projectId) {
      throw new WarrenError(409, "budget_id_conflict", "budget id is already in use")
    }
    let rows: Row[]
    try {
      rows = (await tx`
        INSERT INTO budget (id, project_id, scope, scope_ref, time_window, metric, currency,
                            soft_limit, hard_limit, updated_by)
        VALUES (${id}, ${projectId}, ${b.scope}, ${b.scopeRef ?? null}, ${b.window}, ${b.metric},
                ${b.currency ?? null}, ${b.softLimit ?? null}, ${b.hardLimit}, ${actor.id})
        ON CONFLICT (id) DO UPDATE SET
          scope = EXCLUDED.scope, scope_ref = EXCLUDED.scope_ref,
          time_window = EXCLUDED.time_window, metric = EXCLUDED.metric,
          currency = EXCLUDED.currency, soft_limit = EXCLUDED.soft_limit,
          hard_limit = EXCLUDED.hard_limit, updated_by = EXCLUDED.updated_by, updated_at = now()
        RETURNING *`) as Row[]
    } catch (err) {
      if (String((err as Error).message).includes("budget_one_per_target")) {
        throw new WarrenError(409, "budget_exists", "another budget already covers this target")
      }
      throw err
    }
    const budget = toBudget(rows[0]!)
    const prior = before[0] === undefined ? null : toBudget(before[0])
    if (JSON.stringify(prior) !== JSON.stringify(budget)) {
      await appendEvent(
        tx,
        buildEnvelope(
          { type: "warren.budget.set", schemaVersion: 1, payload: { budget, previous: prior } },
          { projectId, actor, correlationId },
        ),
      )
    }
    return budget
  })
}

/**
 * Where a budget stands now. Open reservations count at the larger of what they set
 * aside and what was already spent under them; everything else counts at what was
 * recorded. Expired reservations no longer hold capacity.
 */
async function status(tx: SQL, projectId: string, b: Budget): Promise<BudgetStatus> {
  const start = (await tx.unsafe(
    b.window === "total"
      ? "SELECT NULL::timestamptz AS s"
      : `SELECT date_trunc('${b.window}', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS s`,
  )) as Row[]
  const windowStart =
    start[0]!["s"] === null ? null : new Date(start[0]!["s"] as string).toISOString()
  const ref = b.scopeRef
  const amount =
    b.metric === "cost"
      ? "coalesce(u.estimated_cost_micros, 0)"
      : "(u.input_tokens + u.output_tokens + u.cache_read_tokens + u.cache_write_tokens)"
  const reservedMax = b.metric === "cost" ? "r.max_cost_micros" : "r.max_tokens"
  const usageScope =
    b.scope === "agent"
      ? "u.agent_id = $2"
      : b.scope === "task"
        ? "u.task_id = $2"
        : "$2::uuid IS NULL"
  const resScope =
    b.scope === "agent"
      ? "r.agent_id = $2"
      : b.scope === "task"
        ? "r.task_id = $2"
        : "$2::uuid IS NULL"
  const usageCurrency =
    b.metric === "cost" ? "(u.currency = $4 OR u.currency IS NULL)" : "$4::text IS NULL"
  const resCurrency = b.metric === "cost" ? "r.currency = $4" : "$4::text IS NULL"

  // Fragments above are chosen from fixed strings; every value is a bound parameter.
  const rows = (await tx.unsafe(
    `WITH open AS (
       SELECT r.id, ${reservedMax} AS max,
              coalesce((SELECT sum(${amount}) FROM usage_record u
                        WHERE u.reservation_id = r.id AND ${usageCurrency}), 0) AS spent
       FROM reservation r
       WHERE r.project_id = $1 AND r.state = 'held' AND r.expires_at > now()
         AND ${resScope} AND ${resCurrency} AND ${reservedMax} IS NOT NULL
     )
     SELECT
       (SELECT coalesce(sum(${amount}), 0) FROM usage_record u
        WHERE u.project_id = $1 AND ${usageScope} AND ${usageCurrency}
          AND ($3::timestamptz IS NULL OR u.occurred_at >= $3)
          AND (u.reservation_id IS NULL OR u.reservation_id NOT IN (SELECT id FROM open))) AS used,
       (SELECT coalesce(sum(greatest(max, spent)), 0) FROM open) AS reserved,
       (SELECT count(*) FROM usage_record u
        WHERE u.project_id = $1 AND ${usageScope}
          AND ($3::timestamptz IS NULL OR u.occurred_at >= $3)
          AND u.estimated_cost_micros IS NULL) AS unpriced`,
    [projectId, ref, windowStart, b.currency],
  )) as Row[]
  const used = n(rows[0]!["used"])
  const reserved = n(rows[0]!["reserved"])
  return {
    ...b,
    windowStart,
    used,
    reserved,
    remaining: Math.max(0, b.hardLimit - used - reserved),
    unpricedRequests: b.metric === "cost" ? n(rows[0]!["unpriced"]) : 0,
  }
}

export async function listBudgets(sql: SQL, projectId: string): Promise<BudgetStatus[]> {
  return sql.begin(async (tx) => {
    const rows =
      (await tx`SELECT * FROM budget WHERE project_id = ${projectId} ORDER BY id`) as Row[]
    const out: BudgetStatus[] = []
    for (const r of rows) out.push(await status(tx, projectId, toBudget(r)))
    return out
  })
}

export interface Reservation {
  readonly id: string
  readonly agentId: string
  readonly taskId: string | null
  readonly maxCostMicros: number | null
  readonly currency: string | null
  readonly maxTokens: number | null
  readonly state: "held" | "settled" | "released"
  readonly expiresAt: string
}

function toReservation(r: Row): Reservation {
  return {
    id: String(r["id"]),
    agentId: String(r["agent_id"]),
    taskId: (r["task_id"] as string | null) ?? null,
    maxCostMicros: r["max_cost_micros"] === null ? null : n(r["max_cost_micros"]),
    currency: (r["currency"] as string | null) ?? null,
    maxTokens: r["max_tokens"] === null ? null : n(r["max_tokens"]),
    state: r["state"] as Reservation["state"],
    expiresAt: new Date(r["expires_at"] as string).toISOString(),
  }
}

export interface Denial {
  readonly budgetId: string
  readonly scope: Budget["scope"]
  readonly metric: Budget["metric"]
  readonly reason: "would_exceed_hard_limit" | "amount_not_stated"
  readonly requested: number | null
  readonly remaining: number
}

export type ReserveOutcome =
  | {
      readonly granted: true
      readonly reservation: Reservation
      readonly softLimitsCrossed: string[]
    }
  | { readonly granted: false; readonly denials: Denial[] }

/**
 * Sets capacity aside for one execution, or refuses.
 *
 * Every budget that applies (project, this agent, this task) is locked first, so two
 * requests can never both be granted the same remaining capacity. All must have room.
 * A budget whose metric the request does not state refuses it: an execution with no
 * stated ceiling cannot be shown to fit.
 */
export async function reserve(
  sql: SQL,
  projectId: string,
  actor: Actor,
  r: ReservationInput,
  correlationId: string,
  /** The same reservation is already held on the upstream node (ADR 0020). */
  federated = false,
): Promise<ReserveOutcome> {
  return sql.begin(async (tx): Promise<ReserveOutcome> => {
    const prior = (await tx`SELECT * FROM reservation WHERE id = ${r.id}`) as Row[]
    if (prior[0] !== undefined) {
      if (prior[0]["project_id"] !== projectId || prior[0]["agent_id"] !== actor.id) {
        throw new WarrenError(409, "reservation_id_conflict", "reservation id is already in use")
      }
      return { granted: true, reservation: toReservation(prior[0]), softLimitsCrossed: [] }
    }
    if (r.taskId !== undefined) {
      const t = await tx`SELECT 1 FROM task WHERE id = ${r.taskId} AND project_id = ${projectId}`
      if (t.length === 0) throw new WarrenError(422, "unknown_task", "task is not in this project")
    }
    // Locked in id order so concurrent requests cannot deadlock.
    const budgets = (await tx`
      SELECT * FROM budget
      WHERE project_id = ${projectId}
        AND (scope = 'project'
             OR (scope = 'agent' AND scope_ref = ${actor.id})
             OR (scope = 'task' AND scope_ref = ${r.taskId ?? null}))
        AND (metric = 'tokens' OR currency = ${r.currency ?? null} OR ${r.currency ?? null}::text IS NULL)
      ORDER BY id
      FOR UPDATE`) as Row[]

    const denials: Denial[] = []
    const soft: string[] = []
    for (const row of budgets) {
      const s = await status(tx, projectId, toBudget(row))
      const requested = s.metric === "cost" ? r.maxCostMicros : r.maxTokens
      const base = { budgetId: s.id, scope: s.scope, metric: s.metric, remaining: s.remaining }
      if (requested === undefined) {
        denials.push({ ...base, reason: "amount_not_stated", requested: null })
      } else if (requested > s.remaining) {
        denials.push({ ...base, reason: "would_exceed_hard_limit", requested })
      } else if (s.softLimit !== null && s.used + s.reserved + requested > s.softLimit) {
        soft.push(s.id)
      }
    }

    const event = (type: string, payload: Record<string, unknown>): Promise<unknown> =>
      appendEvent(
        tx,
        buildEnvelope(
          {
            type: `warren.reservation.${type}`,
            schemaVersion: 1,
            payload,
            context: { agentId: actor.id, ...(r.taskId !== undefined && { taskId: r.taskId }) },
          },
          { projectId, actor, correlationId },
        ),
      )

    if (denials.length > 0) {
      await event("denied", { reservationId: r.id, denials })
      return { granted: false, denials }
    }
    const rows = (await tx`
      INSERT INTO reservation (id, project_id, agent_id, task_id, execution_id, currency,
                               max_cost_micros, max_tokens, expires_at, upstream_state)
      VALUES (${r.id}, ${projectId}, ${actor.id}, ${r.taskId ?? null}, ${r.executionId ?? null},
              ${r.currency ?? null}, ${r.maxCostMicros ?? null}, ${r.maxTokens ?? null},
              now() + ${r.ttlSeconds} * interval '1 second', ${federated ? "open" : null})
      RETURNING *`) as Row[]
    const reservation = toReservation(rows[0]!)
    await event("granted", { reservation, softLimitsCrossed: soft })
    return { granted: true, reservation, softLimitsCrossed: soft }
  })
}

/**
 * Closes a reservation: `settled` after the execution ran, `released` if it never did.
 * From then on only what was actually recorded under it counts against budgets, so the
 * unused part becomes available again. Repeating is a no-op.
 */
export async function closeReservation(
  sql: SQL,
  projectId: string,
  id: string,
  actor: Actor,
  how: "settled" | "released",
  correlationId: string,
): Promise<{
  reservation: Reservation
  actualCostMicros: Record<string, number>
  actualTokens: number
}> {
  return sql.begin(async (tx) => {
    const rows = (await tx`
      SELECT * FROM reservation WHERE id = ${id} AND project_id = ${projectId} FOR UPDATE`) as Row[]
    const row = rows[0]
    if (row === undefined) throw new WarrenError(404, "not_found", "reservation not found")
    if (row["agent_id"] !== actor.id && actor.kind !== "service") {
      throw new WarrenError(
        403,
        "forbidden",
        "only the holder or a service may close a reservation",
      )
    }
    const actual = (await tx`
      SELECT currency, coalesce(sum(estimated_cost_micros), 0) AS cost,
             coalesce(sum(input_tokens + output_tokens + cache_read_tokens + cache_write_tokens), 0) AS tokens
      FROM usage_record WHERE reservation_id = ${id} GROUP BY currency`) as Row[]
    const actualCostMicros: Record<string, number> = {}
    let actualTokens = 0
    for (const a of actual) {
      actualTokens += n(a["tokens"])
      if (a["currency"] !== null) actualCostMicros[String(a["currency"])] = n(a["cost"])
    }
    if (row["state"] !== "held")
      return { reservation: toReservation(row), actualCostMicros, actualTokens }
    const closed = (await tx`
      UPDATE reservation SET state = ${how}, closed_at = now(),
        upstream_state = CASE WHEN upstream_state = 'open' THEN 'closing' ELSE upstream_state END
      WHERE id = ${id} RETURNING *`) as Row[]
    const reservation = toReservation(closed[0]!)
    await appendEvent(
      tx,
      buildEnvelope(
        {
          type: `warren.reservation.${how}`,
          schemaVersion: 1,
          payload: { reservation, actualCostMicros, actualTokens },
          context: {
            agentId: reservation.agentId,
            ...(reservation.taskId !== null && { taskId: reservation.taskId }),
          },
        },
        { projectId, actor, correlationId },
      ),
    )
    return { reservation, actualCostMicros, actualTokens }
  })
}

/**
 * Task budgets whose hard limit recorded usage has reached. Called after usage is
 * recorded so the caller can stop the task. Looks at what was actually recorded, not at
 * what is merely set aside.
 */
export async function exhaustedTaskBudgets(
  sql: SQL,
  projectId: string,
  taskId: string,
): Promise<string[]> {
  const rows = (await sql`
    SELECT b.id
    FROM budget b
    WHERE b.project_id = ${projectId} AND b.scope = 'task' AND b.scope_ref = ${taskId}
      AND b.hard_limit <= (
        SELECT coalesce(sum(CASE WHEN b.metric = 'cost' THEN coalesce(u.estimated_cost_micros, 0)
                                 ELSE u.input_tokens + u.output_tokens + u.cache_read_tokens
                                      + u.cache_write_tokens END), 0)
        FROM usage_record u
        WHERE u.task_id = b.scope_ref
          AND (b.metric = 'tokens' OR u.currency = b.currency))
    ORDER BY b.id`) as Row[]
  return rows.map((r) => String(r["id"]))
}
