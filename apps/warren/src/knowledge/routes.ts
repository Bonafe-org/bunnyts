import { requireRole } from "../auth.ts"
import { canWrite } from "../domain/project.ts"
import { WarrenError } from "../errors.ts"
import { body, type Ctx, json, MAX_PAGE, uuidParam } from "../http/shared.ts"
import {
  AddEvidence,
  Decision,
  ExperimentPlan,
  ExperimentResult,
  KNOWLEDGE_STATUS,
  KnowledgeInput,
  type KnowledgeStatus,
} from "./domain.ts"
import {
  abandonExperiment,
  addEvidence,
  completeExperiment,
  decide,
  getExperiment,
  getKnowledge,
  listExperiments,
  listKnowledge,
  planExperiment,
  propose,
  recordKnowledge,
  startExperiment,
} from "./store.ts"

const notFound = (): never => {
  throw new WarrenError(404, "not_found", "not found")
}

/** `/v1/projects/:id/{knowledge,experiments}...` */
export async function knowledgeRoute(
  c: Ctx,
  projectId: string,
  [area, a, b]: (string | undefined)[],
): Promise<Response> {
  const role = await requireRole(c.deps.sql, c.actor, projectId)
  const m = c.req.method
  const ctx = { projectId, actor: c.actor, correlationId: c.correlationId }
  const { sql } = c.deps
  const written = <T>(status: number, payload: T): Response => {
    c.deps.onEventAppended?.()
    return json(status, payload, c.correlationId)
  }
  const writer = (): void => {
    if (!canWrite(role)) throw new WarrenError(403, "forbidden", "read-only membership")
  }
  const limit = Math.min(
    MAX_PAGE,
    Math.max(1, Number(c.url.searchParams.get("limit") ?? 100) || 100),
  )

  if (area === "knowledge") {
    if (a === undefined && m === "GET") {
      const status = c.url.searchParams.get("status") ?? undefined
      if (status !== undefined && !KNOWLEDGE_STATUS.includes(status as KnowledgeStatus)) {
        throw new WarrenError(
          422,
          "invalid_query",
          `status must be one of ${KNOWLEDGE_STATUS.join(", ")}`,
        )
      }
      const tag = c.url.searchParams.get("tag") ?? undefined
      const knowledge = await listKnowledge(sql, projectId, {
        limit,
        ...(status !== undefined && { status: status as KnowledgeStatus }),
        ...(tag !== undefined && { tag }),
      })
      return json(200, { knowledge }, c.correlationId)
    }
    if (a === undefined && m === "POST") {
      writer()
      const r = await recordKnowledge(sql, ctx, await body(c.req, KnowledgeInput))
      return written(r.created ? 201 : 200, { knowledge: r.record })
    }
    if (a === undefined) return notFound()
    const id = uuidParam(a, "knowledge record")
    if (b === undefined && m === "GET") {
      return json(200, { knowledge: await getKnowledge(sql, projectId, id) }, c.correlationId)
    }
    if (m !== "POST") return notFound()
    writer()
    if (b === "evidence") {
      const input = await body(c.req, AddEvidence)
      return written(200, { knowledge: await addEvidence(sql, ctx, id, input.evidence) })
    }
    if (b === "propose") return written(200, { knowledge: await propose(sql, ctx, id) })
    if (b === "verify" || b === "reject") {
      const { note } = await body(c.req, Decision)
      const verdict = b === "verify" ? "verified" : "rejected"
      return written(200, { knowledge: await decide(sql, ctx, id, verdict, note) })
    }
    return notFound()
  }

  if (a === undefined && m === "GET") {
    return json(200, { experiments: await listExperiments(sql, projectId, limit) }, c.correlationId)
  }
  if (a === undefined) return notFound()
  const id = uuidParam(a, "experiment")
  if (b === undefined && m === "GET") {
    return json(200, { experiment: await getExperiment(sql, projectId, id) }, c.correlationId)
  }
  writer()
  if (b === undefined && m === "PUT") {
    return written(200, {
      experiment: await planExperiment(sql, ctx, id, await body(c.req, ExperimentPlan)),
    })
  }
  if (m !== "POST") return notFound()
  if (b === "start") return written(200, { experiment: await startExperiment(sql, ctx, id) })
  if (b === "complete") {
    const result = await body(c.req, ExperimentResult)
    return written(200, { experiment: await completeExperiment(sql, ctx, id, result) })
  }
  if (b === "abandon") {
    const { note } = await body(c.req, Decision)
    return written(200, { experiment: await abandonExperiment(sql, ctx, id, note) })
  }
  return notFound()
}
