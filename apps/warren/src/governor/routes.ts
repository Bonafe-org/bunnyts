import { z } from "zod"
import { requireRole } from "../auth.ts"
import { canWrite } from "../domain/project.ts"
import { WarrenError } from "../errors.ts"
import { body, type Ctx, json } from "../http/shared.ts"
import { CatalogInput, ProviderId, UsageInput } from "./domain.ts"
import {
  type GroupBy,
  GROUPS,
  listRegistry,
  putCatalog,
  putModel,
  putProvider,
  recordUsage,
  summarize,
} from "./ledger.ts"

const notFound = (): never => {
  throw new WarrenError(404, "not_found", "not found")
}

const ProviderBody = z.strictObject({ name: z.string().min(1).max(200) })

/** `/v1/governor/...`: the registry and price catalogs. Reading needs any actor; writing, an admin. */
export async function governorRoute(
  c: Ctx,
  [a, b, d, e]: (string | undefined)[],
): Promise<Response> {
  const m = c.req.method
  const admin = (): void => {
    if (!c.actor.isAdmin) throw new WarrenError(403, "forbidden", "admin only")
  }
  if (a === "providers") {
    if (b === undefined && m === "GET") {
      return json(200, { providers: await listRegistry(c.deps.sql) }, c.correlationId)
    }
    const provider = ProviderId.safeParse(b)
    if (!provider.success) return notFound()
    if (d === undefined && m === "PUT") {
      admin()
      await putProvider(c.deps.sql, provider.data, (await body(c.req, ProviderBody)).name)
      return json(200, { provider: provider.data }, c.correlationId)
    }
    if (d === "models" && e !== undefined && m === "PUT") {
      admin()
      const model = decodeURIComponent(e)
      if (model.length < 1 || model.length > 200) return notFound()
      await putModel(c.deps.sql, provider.data, model)
      return json(200, { provider: provider.data, model }, c.correlationId)
    }
  }
  if (a === "catalogs" && b !== undefined && d === undefined && m === "PUT") {
    admin()
    const version = Number(b)
    if (!Number.isInteger(version) || version < 1) return notFound()
    const outcome = await putCatalog(c.deps.sql, version, await body(c.req, CatalogInput), c.actor)
    return json(outcome === "created" ? 201 : 200, { version, outcome }, c.correlationId)
  }
  return notFound()
}

const Instant = z.iso.datetime({ offset: true })

/** `/v1/projects/:id/usage...` */
export async function governorProjectRoute(
  c: Ctx,
  projectId: string,
  [a, extra]: (string | undefined)[],
): Promise<Response> {
  if (extra !== undefined) return notFound()
  const role = await requireRole(c.deps.sql, c.actor, projectId)
  if (a === undefined && c.req.method === "POST") {
    if (!canWrite(role)) throw new WarrenError(403, "forbidden", "read-only membership")
    const input = await body(c.req, UsageInput)
    // Reporting for someone else would let an agent hide its own consumption.
    if (input.agentId !== undefined && input.agentId !== c.actor.id && c.actor.kind !== "service") {
      throw new WarrenError(403, "forbidden", "only a service may report usage for another actor")
    }
    const r = await recordUsage(c.deps.sql, projectId, c.actor, input, c.correlationId)
    if (r.outcome !== "duplicate") c.deps.onEventAppended?.()
    return json(
      r.outcome === "created" ? 201 : 200,
      { usage: r.record, outcome: r.outcome },
      c.correlationId,
    )
  }
  if (a === "summary" && c.req.method === "GET") {
    const q = c.url.searchParams
    const from = Instant.safeParse(q.get("from"))
    const to = Instant.safeParse(q.get("to"))
    const groupBy = q.get("groupBy") ?? "model"
    if (!from.success || !to.success || !(groupBy in GROUPS)) {
      throw new WarrenError(
        422,
        "invalid_query",
        `from and to must be timestamps; groupBy one of ${Object.keys(GROUPS).join(", ")}`,
      )
    }
    const buckets = await summarize(c.deps.sql, projectId, from.data, to.data, groupBy as GroupBy)
    return json(
      200,
      {
        from: from.data,
        to: to.data,
        groupBy,
        costBasis: "estimate from the price catalog; not a bill",
        buckets,
      },
      c.correlationId,
    )
  }
  return notFound()
}
