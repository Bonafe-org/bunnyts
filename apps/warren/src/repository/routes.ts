/** HTTP routes of the repository index: an indexer's writes and everyone's questions. */
import type { z } from "zod"
import { requireRole } from "../auth.ts"
import { canWrite } from "../domain/project.ts"
import { WarrenError } from "../errors.ts"
import { body, type Ctx, json, MAX_PAGE, uuidParam } from "../http/shared.ts"
import {
  DEFAULT_IMPACT_DEPTH,
  MAX_IMPACT_DEPTH,
  NameQuery,
  NewRepository,
  PathQuery,
  SnapshotBatch,
  StartSnapshot,
  SYMBOL_KINDS,
  type SymbolKind,
} from "./domain.ts"
import {
  abandonSnapshot,
  completeSnapshot,
  createRepository,
  duplicateCandidates,
  fileDependencies,
  fileDependents,
  fileImpact,
  fileOutline,
  getRepository,
  listFiles,
  listRepositories,
  repositoryStatus,
  searchSymbols,
  startSnapshot,
  submitBatch,
} from "./store.ts"

const notFound = (): never => {
  throw new WarrenError(404, "not_found", "not found")
}

const invalidQuery = (message: string): never => {
  throw new WarrenError(422, "invalid_query", message)
}

/** `/v1/projects/:id/repositories...` */
export async function repositoryRoute(
  c: Ctx,
  projectId: string,
  [rid, area, sid, action, extra]: (string | undefined)[],
): Promise<Response> {
  const role = await requireRole(c.deps.sql, c.actor, projectId)
  const m = c.req.method
  const ctx = { projectId, actor: c.actor, correlationId: c.correlationId }
  const { sql } = c.deps
  const query = c.url.searchParams
  /**
   * Writing needs a write role and an actor that is not an agent: an agent reads text it
   * does not control, and the index is what other agents will trust.
   */
  const writer = (): void => {
    if (!canWrite(role)) throw new WarrenError(403, "forbidden", "read-only membership")
    if (c.actor.kind === "agent") {
      throw new WarrenError(403, "forbidden", "an agent cannot write to the repository index")
    }
  }
  const bounded = (name: string, fallback: number, max: number): number =>
    Math.min(max, Math.max(1, Math.trunc(Number(query.get(name) ?? fallback)) || fallback))
  const limit = bounded("limit", 100, MAX_PAGE)
  const param = <T>(name: string, schema: z.ZodType<T>, what: string): T => {
    const parsed = schema.safeParse(query.get(name) ?? undefined)
    return parsed.success ? parsed.data : invalidQuery(`${name} must be ${what}`)
  }
  const path = (): string => param("path", PathQuery, "a relative path")

  if (extra !== undefined) return notFound()
  if (rid === undefined) {
    if (m === "GET") {
      return json(
        200,
        { repositories: await listRepositories(sql, projectId, limit) },
        c.correlationId,
      )
    }
    if (m !== "POST") return notFound()
    writer()
    const { name } = await body(c.req, NewRepository)
    const r = await createRepository(sql, ctx, name)
    return json(r.created ? 201 : 200, { repository: r.repository }, c.correlationId)
  }
  const repositoryId = uuidParam(rid, "repository")

  if (area === "snapshots") {
    if (m !== "POST") return notFound()
    writer()
    if (sid === undefined) {
      const r = await startSnapshot(sql, ctx, repositoryId, await body(c.req, StartSnapshot))
      return json(r.created ? 201 : 200, { snapshot: r.snapshot }, c.correlationId)
    }
    const snapshotId = uuidParam(sid, "snapshot")
    if (action === "batch") {
      const batch = await body(c.req, SnapshotBatch)
      const accepted = await submitBatch(sql, ctx, repositoryId, snapshotId, batch)
      return json(200, { accepted }, c.correlationId)
    }
    if (action === "complete") {
      const r = await completeSnapshot(sql, ctx, repositoryId, snapshotId)
      if (r.changed) c.deps.onEventAppended?.()
      return json(200, { snapshot: r.snapshot }, c.correlationId)
    }
    if (action === "abandon") {
      const snapshot = await abandonSnapshot(sql, ctx, repositoryId, snapshotId)
      return json(200, { snapshot }, c.correlationId)
    }
    return notFound()
  }

  if (m !== "GET" || sid !== undefined) return notFound()
  if (area === undefined) {
    return json(200, await repositoryStatus(sql, projectId, repositoryId), c.correlationId)
  }
  // Every question below is about one repository, and only one of this project.
  await getRepository(sql, projectId, repositoryId)

  if (area === "files") {
    const prefix = query.get("prefix") ?? undefined
    const after = query.get("after") ?? undefined
    const contains = query.get("contains") ?? undefined
    if ((prefix?.length ?? 0) > 1024 || (after?.length ?? 0) > 1024) {
      invalidQuery("prefix and after are at most 1024 characters")
    }
    if ((contains?.length ?? 0) > 200) invalidQuery("contains is at most 200 characters")
    const page = await listFiles(sql, repositoryId, {
      limit,
      ...(prefix !== undefined && prefix !== "" && { prefix }),
      ...(contains !== undefined && contains !== "" && { contains }),
      ...(after !== undefined && after !== "" && { after }),
    })
    return json(200, page, c.correlationId)
  }
  if (area === "symbols") {
    const name = param("q", NameQuery, "1 to 200 characters")
    const kind = query.get("kind") ?? undefined
    if (kind !== undefined && !SYMBOL_KINDS.includes(kind as SymbolKind)) {
      invalidQuery(`kind must be one of ${SYMBOL_KINDS.join(", ")}`)
    }
    const exported = query.get("exported") ?? undefined
    if (exported !== undefined && exported !== "true" && exported !== "false") {
      invalidQuery("exported must be true or false")
    }
    const symbols = await searchSymbols(sql, repositoryId, {
      name,
      limit,
      ...(kind !== undefined && { kind: kind as SymbolKind }),
      ...(exported !== undefined && { exported: exported === "true" }),
    })
    return json(200, { symbols }, c.correlationId)
  }
  if (area === "outline") {
    return json(200, await fileOutline(sql, repositoryId, path()), c.correlationId)
  }
  if (area === "dependencies") {
    return json(200, { edges: await fileDependencies(sql, repositoryId, path()) }, c.correlationId)
  }
  if (area === "dependents") {
    return json(200, await fileDependents(sql, repositoryId, path(), limit), c.correlationId)
  }
  if (area === "impact") {
    const depth = bounded("depth", DEFAULT_IMPACT_DEPTH, MAX_IMPACT_DEPTH)
    const impact = await fileImpact(sql, repositoryId, path(), depth, limit)
    return json(200, { depth, ...impact }, c.correlationId)
  }
  if (area === "duplicates") {
    return json(
      200,
      { duplicates: await duplicateCandidates(sql, repositoryId, limit) },
      c.correlationId,
    )
  }
  return notFound()
}
