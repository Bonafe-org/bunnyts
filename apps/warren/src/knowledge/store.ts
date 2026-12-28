/**
 * Knowledge records and experiments.
 *
 * A claim moves observed → proposed → verified. Anyone who can write to the project can
 * record and propose; only a person other than the author can verify. The point is that
 * an agent's conclusion never becomes project knowledge on the agent's own say-so.
 */
import type { SQL } from "bun"
import type { Actor } from "../domain/actor.ts"
import { buildEnvelope } from "../domain/envelope.ts"
import { WarrenError } from "../errors.ts"
import { appendEvent } from "../events/publish.ts"
import type {
  Evidence,
  ExperimentPlan,
  ExperimentResult,
  KnowledgeInput,
  KnowledgeStatus,
} from "./domain.ts"

type Row = Record<string, unknown>
const iso = (v: unknown): string | null =>
  v === null || v === undefined ? null : new Date(v as string).toISOString()
const parsed = <T>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T

export interface Knowledge {
  readonly id: string
  readonly projectId: string
  readonly statement: string
  readonly tags: readonly string[]
  readonly status: KnowledgeStatus
  readonly evidence: readonly Evidence[]
  readonly supersedes: string | null
  readonly supersededBy: string | null
  readonly authorId: string
  readonly taskId: string | null
  readonly createdAt: string
  readonly decidedBy: string | null
  readonly decidedAt: string | null
  readonly decisionNote: string | null
}

function toKnowledge(r: Row): Knowledge {
  return {
    id: String(r["id"]),
    projectId: String(r["project_id"]),
    statement: String(r["statement"]),
    tags: r["tags"] as string[],
    status: r["status"] as KnowledgeStatus,
    evidence: parsed<Evidence[]>(r["evidence"]),
    supersedes: (r["supersedes"] as string | null) ?? null,
    supersededBy: (r["superseded_by"] as string | null) ?? null,
    authorId: String(r["author_id"]),
    taskId: (r["task_id"] as string | null) ?? null,
    createdAt: iso(r["created_at"])!,
    decidedBy: (r["decided_by"] as string | null) ?? null,
    decidedAt: iso(r["decided_at"]),
    decisionNote: (r["decision_note"] as string | null) ?? null,
  }
}

interface Ctx {
  readonly projectId: string
  readonly actor: Actor
  readonly correlationId: string
}

const emit = (
  tx: SQL,
  c: Ctx,
  type: string,
  payload: Record<string, unknown>,
  taskId?: string | null,
) =>
  appendEvent(
    tx,
    buildEnvelope(
      { type, schemaVersion: 1, payload, ...(taskId != null && { context: { taskId } }) },
      { projectId: c.projectId, actor: c.actor, correlationId: c.correlationId },
    ),
  )

/** Evidence that points inside Warren must point at something real in this project. */
async function checkEvidence(
  tx: SQL,
  projectId: string,
  evidence: readonly Evidence[],
): Promise<void> {
  for (const e of evidence) {
    const found =
      e.type === "event"
        ? await tx`SELECT 1 FROM event_log WHERE id = ${e.ref} AND project_id = ${projectId}`
        : e.type === "task"
          ? await tx`SELECT 1 FROM task WHERE id = ${e.ref} AND project_id = ${projectId}`
          : e.type === "experiment"
            ? await tx`SELECT 1 FROM experiment WHERE id = ${e.ref} AND project_id = ${projectId}`
            : [1]
    if (found.length === 0) {
      throw new WarrenError(422, "unknown_evidence", `${e.type} ${e.ref} is not in this project`)
    }
  }
}

async function locked(tx: SQL, projectId: string, id: string): Promise<Knowledge> {
  const rows = (await tx`
    SELECT * FROM knowledge WHERE id = ${id} AND project_id = ${projectId} FOR UPDATE`) as Row[]
  if (rows[0] === undefined) throw new WarrenError(404, "not_found", "knowledge record not found")
  return toKnowledge(rows[0])
}

/** Records an observation. Repeating the same id changes nothing. */
export async function recordKnowledge(
  sql: SQL,
  c: Ctx,
  k: KnowledgeInput,
): Promise<{ record: Knowledge; created: boolean }> {
  return sql.begin(async (tx) => {
    const prior = (await tx`SELECT * FROM knowledge WHERE id = ${k.id}`) as Row[]
    if (prior[0] !== undefined) {
      if (prior[0]["project_id"] !== c.projectId) {
        throw new WarrenError(409, "knowledge_id_conflict", "id is already in use")
      }
      return { record: toKnowledge(prior[0]), created: false }
    }
    await checkEvidence(tx, c.projectId, k.evidence)
    if (k.taskId !== undefined) {
      const t = await tx`SELECT 1 FROM task WHERE id = ${k.taskId} AND project_id = ${c.projectId}`
      if (t.length === 0) throw new WarrenError(422, "unknown_task", "task is not in this project")
    }
    if (k.supersedes !== undefined) {
      const s = (await tx`
        SELECT status FROM knowledge WHERE id = ${k.supersedes} AND project_id = ${c.projectId}`) as Row[]
      if (s[0]?.["status"] !== "verified") {
        throw new WarrenError(422, "cannot_supersede", "only a verified record can be superseded")
      }
    }
    const rows = (await tx`
      INSERT INTO knowledge (id, project_id, statement, tags, evidence, supersedes, author_id, task_id)
      VALUES (${k.id}, ${c.projectId}, ${k.statement}, ${tx.array(k.tags, "TEXT")},
              ${JSON.stringify(k.evidence)}::jsonb, ${k.supersedes ?? null}, ${c.actor.id},
              ${k.taskId ?? null})
      RETURNING *`) as Row[]
    const record = toKnowledge(rows[0]!)
    await emit(tx, c, "warren.knowledge.observed", { knowledge: record }, record.taskId)
    return { record, created: true }
  })
}

/** Adds evidence while the claim is still open. */
export async function addEvidence(
  sql: SQL,
  c: Ctx,
  id: string,
  evidence: readonly Evidence[],
): Promise<Knowledge> {
  return sql.begin(async (tx) => {
    const k = await locked(tx, c.projectId, id)
    if (k.status !== "observed" && k.status !== "proposed") {
      throw new WarrenError(409, "closed", `a ${k.status} record cannot be changed`)
    }
    await checkEvidence(tx, c.projectId, evidence)
    const all = [...k.evidence, ...evidence]
    if (all.length > 200)
      throw new WarrenError(422, "too_much_evidence", "at most 200 evidence items")
    const rows = (await tx`
      UPDATE knowledge SET evidence = ${JSON.stringify(all)}::jsonb WHERE id = ${id} RETURNING *`) as Row[]
    await emit(tx, c, "warren.knowledge.evidence_added", { knowledgeId: id, evidence }, k.taskId)
    return toKnowledge(rows[0]!)
  })
}

/** Puts an observation forward for verification. Needs evidence. */
export async function propose(sql: SQL, c: Ctx, id: string): Promise<Knowledge> {
  return sql.begin(async (tx) => {
    const k = await locked(tx, c.projectId, id)
    if (k.status === "proposed") return k
    if (k.status !== "observed")
      throw new WarrenError(409, "closed", `a ${k.status} record cannot be proposed`)
    if (k.evidence.length === 0) {
      throw new WarrenError(422, "no_evidence", "a claim cannot be proposed without evidence")
    }
    const rows =
      (await tx`UPDATE knowledge SET status = 'proposed' WHERE id = ${id} RETURNING *`) as Row[]
    await emit(tx, c, "warren.knowledge.proposed", { knowledgeId: id }, k.taskId)
    return toKnowledge(rows[0]!)
  })
}

/**
 * Verifies or rejects a proposed claim. Only a person, and not the author: checking
 * your own claim is not verification.
 */
export async function decide(
  sql: SQL,
  c: Ctx,
  id: string,
  verdict: "verified" | "rejected",
  note: string,
): Promise<Knowledge> {
  if (c.actor.kind !== "human")
    throw new WarrenError(403, "forbidden", "only a person can decide on a claim")
  return sql.begin(async (tx) => {
    const k = await locked(tx, c.projectId, id)
    if (k.status === verdict) return k
    if (k.status !== "proposed")
      throw new WarrenError(409, "not_proposed", `the record is ${k.status}`)
    if (k.authorId === c.actor.id) {
      throw new WarrenError(403, "forbidden", "the author cannot decide on their own claim")
    }
    if (verdict === "verified") {
      // An experiment only counts as evidence once it has a recorded result.
      for (const e of k.evidence) {
        if (e.type !== "experiment") continue
        const x = (await tx`SELECT state FROM experiment WHERE id = ${e.ref}`) as Row[]
        if (x[0]?.["state"] !== "completed") {
          throw new WarrenError(
            422,
            "experiment_not_completed",
            `experiment ${e.ref} has no result yet`,
          )
        }
      }
    }
    const rows = (await tx`
      UPDATE knowledge SET status = ${verdict}, decided_by = ${c.actor.id}, decided_at = now(),
        decision_note = ${note}
      WHERE id = ${id} RETURNING *`) as Row[]
    await emit(tx, c, `warren.knowledge.${verdict}`, { knowledgeId: id, note }, k.taskId)
    if (verdict === "verified" && k.supersedes !== null) {
      const old = (await tx`
        UPDATE knowledge SET status = 'superseded', superseded_by = ${id}
        WHERE id = ${k.supersedes} AND status = 'verified' RETURNING id`) as Row[]
      if (old.length > 0) {
        await emit(tx, c, "warren.knowledge.superseded", { knowledgeId: k.supersedes, by: id })
      }
    }
    return toKnowledge(rows[0]!)
  })
}

export async function getKnowledge(sql: SQL, projectId: string, id: string): Promise<Knowledge> {
  const rows =
    (await sql`SELECT * FROM knowledge WHERE id = ${id} AND project_id = ${projectId}`) as Row[]
  if (rows[0] === undefined) throw new WarrenError(404, "not_found", "knowledge record not found")
  return toKnowledge(rows[0])
}

export async function listKnowledge(
  sql: SQL,
  projectId: string,
  filter: { status?: KnowledgeStatus; tag?: string; limit: number },
): Promise<Knowledge[]> {
  const rows = (await sql`
    SELECT * FROM knowledge
    WHERE project_id = ${projectId}
      AND (${filter.status ?? null}::text IS NULL OR status = ${filter.status ?? null})
      AND (${filter.tag ?? null}::text IS NULL OR tags @> ARRAY[${filter.tag ?? null}]::text[])
    ORDER BY created_at DESC, id
    LIMIT ${filter.limit}`) as Row[]
  return rows.map(toKnowledge)
}

export interface Experiment extends ExperimentPlan {
  readonly id: string
  readonly projectId: string
  readonly state: "planned" | "running" | "completed" | "abandoned"
  readonly repetitions: number | null
  readonly result: string | null
  readonly interpretation: string | null
  readonly reproduce: string | null
  readonly hypothesisHeld: boolean | null
  readonly closingNote: string | null
  readonly createdBy: string
  readonly createdAt: string
  readonly startedAt: string | null
  readonly finishedAt: string | null
}

function toExperiment(r: Row): Experiment {
  return {
    id: String(r["id"]),
    projectId: String(r["project_id"]),
    title: String(r["title"]),
    hypothesis: String(r["hypothesis"]),
    baseline: String(r["baseline"]),
    variables: String(r["variables"]),
    environment: String(r["environment"]),
    metrics: String(r["metrics"]),
    expected: String(r["expected"]),
    plannedRepetitions: Number(r["planned_repetitions"]),
    state: r["state"] as Experiment["state"],
    repetitions: r["repetitions"] === null ? null : Number(r["repetitions"]),
    result: (r["result"] as string | null) ?? null,
    interpretation: (r["interpretation"] as string | null) ?? null,
    reproduce: (r["reproduce"] as string | null) ?? null,
    hypothesisHeld: (r["hypothesis_held"] as boolean | null) ?? null,
    closingNote: (r["closing_note"] as string | null) ?? null,
    createdBy: String(r["created_by"]),
    createdAt: iso(r["created_at"])!,
    startedAt: iso(r["started_at"]),
    finishedAt: iso(r["finished_at"]),
  }
}

async function lockedExperiment(tx: SQL, projectId: string, id: string): Promise<Experiment> {
  const rows = (await tx`
    SELECT * FROM experiment WHERE id = ${id} AND project_id = ${projectId} FOR UPDATE`) as Row[]
  if (rows[0] === undefined) throw new WarrenError(404, "not_found", "experiment not found")
  return toExperiment(rows[0])
}

/**
 * Writes down the plan. It can be revised until the experiment starts; after that the
 * hypothesis and expected result are fixed, so they cannot be fitted to the outcome.
 */
export async function planExperiment(
  sql: SQL,
  c: Ctx,
  id: string,
  p: ExperimentPlan,
): Promise<Experiment> {
  return sql.begin(async (tx) => {
    const prior = (await tx`SELECT * FROM experiment WHERE id = ${id} FOR UPDATE`) as Row[]
    if (prior[0] !== undefined) {
      if (prior[0]["project_id"] !== c.projectId) {
        throw new WarrenError(409, "experiment_id_conflict", "id is already in use")
      }
      const before = toExperiment(prior[0])
      const same = (Object.keys(p) as (keyof ExperimentPlan)[]).every((k) => before[k] === p[k])
      if (same) return before
      if (before.state !== "planned") {
        throw new WarrenError(
          409,
          "plan_fixed",
          "the plan cannot change after the experiment starts",
        )
      }
    }
    const rows = (await tx`
      INSERT INTO experiment (id, project_id, title, hypothesis, baseline, variables, environment,
                              metrics, expected, planned_repetitions, created_by)
      VALUES (${id}, ${c.projectId}, ${p.title}, ${p.hypothesis}, ${p.baseline}, ${p.variables},
              ${p.environment}, ${p.metrics}, ${p.expected}, ${p.plannedRepetitions}, ${c.actor.id})
      ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title, hypothesis = EXCLUDED.hypothesis, baseline = EXCLUDED.baseline,
        variables = EXCLUDED.variables, environment = EXCLUDED.environment,
        metrics = EXCLUDED.metrics, expected = EXCLUDED.expected,
        planned_repetitions = EXCLUDED.planned_repetitions
      RETURNING *`) as Row[]
    const experiment = toExperiment(rows[0]!)
    await emit(tx, c, "warren.experiment.planned", { experiment })
    return experiment
  })
}

export async function startExperiment(sql: SQL, c: Ctx, id: string): Promise<Experiment> {
  return sql.begin(async (tx) => {
    const x = await lockedExperiment(tx, c.projectId, id)
    if (x.state === "running") return x
    if (x.state !== "planned") throw new WarrenError(409, "closed", `the experiment is ${x.state}`)
    const rows = (await tx`
      UPDATE experiment SET state = 'running', started_at = now() WHERE id = ${id} RETURNING *`) as Row[]
    await emit(tx, c, "warren.experiment.started", { experimentId: id })
    return toExperiment(rows[0]!)
  })
}

/** Records the outcome. An experiment is complete only with a result and how to reproduce it. */
export async function completeExperiment(
  sql: SQL,
  c: Ctx,
  id: string,
  r: ExperimentResult,
): Promise<Experiment> {
  return sql.begin(async (tx) => {
    const x = await lockedExperiment(tx, c.projectId, id)
    if (x.state === "completed") return x
    if (x.state !== "running")
      throw new WarrenError(409, "not_running", `the experiment is ${x.state}`)
    const rows = (await tx`
      UPDATE experiment SET state = 'completed', finished_at = now(), repetitions = ${r.repetitions},
        result = ${r.result}, interpretation = ${r.interpretation}, reproduce = ${r.reproduce},
        hypothesis_held = ${r.hypothesisHeld}
      WHERE id = ${id} RETURNING *`) as Row[]
    const experiment = toExperiment(rows[0]!)
    await emit(tx, c, "warren.experiment.completed", {
      experimentId: id,
      hypothesisHeld: r.hypothesisHeld,
      repetitions: r.repetitions,
      fewerRepetitionsThanPlanned: r.repetitions < x.plannedRepetitions,
    })
    return experiment
  })
}

export async function abandonExperiment(
  sql: SQL,
  c: Ctx,
  id: string,
  note: string,
): Promise<Experiment> {
  return sql.begin(async (tx) => {
    const x = await lockedExperiment(tx, c.projectId, id)
    if (x.state === "abandoned") return x
    if (x.state === "completed") throw new WarrenError(409, "closed", "the experiment is completed")
    const rows = (await tx`
      UPDATE experiment SET state = 'abandoned', finished_at = now(), closing_note = ${note}
      WHERE id = ${id} RETURNING *`) as Row[]
    await emit(tx, c, "warren.experiment.abandoned", { experimentId: id, note })
    return toExperiment(rows[0]!)
  })
}

export async function getExperiment(sql: SQL, projectId: string, id: string): Promise<Experiment> {
  const rows =
    (await sql`SELECT * FROM experiment WHERE id = ${id} AND project_id = ${projectId}`) as Row[]
  if (rows[0] === undefined) throw new WarrenError(404, "not_found", "experiment not found")
  return toExperiment(rows[0])
}

export async function listExperiments(
  sql: SQL,
  projectId: string,
  limit: number,
): Promise<Experiment[]> {
  const rows = (await sql`
    SELECT * FROM experiment WHERE project_id = ${projectId}
    ORDER BY created_at DESC, id LIMIT ${limit}`) as Row[]
  return rows.map(toExperiment)
}
