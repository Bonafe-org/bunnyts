import { z } from "zod"
import { requireRole } from "../auth.ts"
import { canWrite } from "../domain/project.ts"
import { WarrenError } from "../errors.ts"
import { body, type Ctx, json, uuidParam } from "../http/shared.ts"
import { requestCancel, SYSTEM } from "../tasks/store.ts"
import {
  closeReservation,
  exhaustedTaskBudgets,
  listBudgets,
  putBudget,
  reserve,
} from "./budget.ts"
import {
  AdmissionFinish,
  AdmissionInput,
  BudgetInput,
  CatalogInput,
  ProviderId,
  ProviderLimitInput,
  ReservationInput,
  UsageInput,
} from "./domain.ts"
import {
  federationStatus,
  HOP_HEADER,
  releaseUpstream,
  reserveUpstream,
  setUpstream,
  upstreamOf,
} from "./federation.ts"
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

import { admit, finishAdmission, listCapacity, putProviderLimit } from "./scheduler.ts"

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
    if (d === "limits") {
      if (e === undefined && m === "GET") {
        return json(200, { limits: await listCapacity(c.deps.sql, provider.data) }, c.correlationId)
      }
      if (e !== undefined && m === "PUT") {
        admin()
        const model = decodeURIComponent(e)
        if (model.length < 1 || model.length > 200) return notFound()
        const input = await body(c.req, ProviderLimitInput)
        const limit = await putProviderLimit(c.deps.sql, provider.data, model, input, c.actor)
        return json(200, { limit }, c.correlationId)
      }
    }
    if (d === "admissions") {
      if (e === undefined && m === "POST") {
        const input = await body(c.req, AdmissionInput)
        const role = await requireRole(c.deps.sql, c.actor, input.projectId)
        if (!canWrite(role)) throw new WarrenError(403, "forbidden", "read-only membership")
        const outcome = await admit(c.deps.sql, provider.data, c.actor, input, c.correlationId)
        c.deps.onEventAppended?.()
        // 429 with Retry-After, so plain HTTP clients back off correctly too.
        if (!outcome.admitted) {
          const res = json(429, outcome, c.correlationId)
          res.headers.set("retry-after", String(Math.ceil(outcome.retryAfterMs / 1000)))
          return res
        }
        return json(200, outcome, c.correlationId)
      }
      if (e !== undefined && m === "POST") {
        const finish = await body(c.req, AdmissionFinish)
        const done = await finishAdmission(
          c.deps.sql,
          uuidParam(e, "admission"),
          c.actor,
          finish,
          c.correlationId,
        )
        c.deps.onEventAppended?.()
        return json(200, done, c.correlationId)
      }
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

/** The same project on the node that owns its budgets; `null` detaches. */
const UpstreamInput = z.strictObject({ projectId: z.uuid().nullable() })

/** `/v1/projects/:id/{usage,budgets,reservations}...` */
export async function governorProjectRoute(
  c: Ctx,
  projectId: string,
  [area, a, b]: (string | undefined)[],
): Promise<Response> {
  const role = await requireRole(c.deps.sql, c.actor, projectId)
  const m = c.req.method
  const writer = (): void => {
    if (!canWrite(role)) throw new WarrenError(403, "forbidden", "read-only membership")
  }
  const sql = c.deps.sql
  const upstreamProject = await upstreamOf(sql, projectId)
  // A request that already came from another node must end here. Passing it on could
  // go round in a circle, and chains of nodes are not supported.
  if (upstreamProject !== null && c.req.headers.has(HOP_HEADER)) {
    throw new WarrenError(422, "federation_loop", "this project's budgets live on another node")
  }

  if (area === "upstream") {
    if (a !== undefined) return notFound()
    if (m === "GET") return json(200, await federationStatus(sql, projectId), c.correlationId)
    if (m === "PUT") {
      // Handing the budgets to another node is the owner's decision, like setting them.
      if (role !== "owner") throw new WarrenError(403, "forbidden", "owner only")
      const input = await body(c.req, UpstreamInput)
      await setUpstream(sql, projectId, input.projectId, c.actor, c.correlationId)
      c.deps.onEventAppended?.()
      return json(200, await federationStatus(sql, projectId), c.correlationId)
    }
    return notFound()
  }

  if (area === "budgets") {
    if (a === undefined && m === "GET") {
      return json(200, { budgets: await listBudgets(c.deps.sql, projectId) }, c.correlationId)
    }
    if (a !== undefined && b === undefined && m === "PUT") {
      // Limits are a project decision, not something an agent sets for itself.
      if (role !== "owner") throw new WarrenError(403, "forbidden", "owner only")
      const input = await body(c.req, BudgetInput)
      const budget = await putBudget(
        c.deps.sql,
        projectId,
        uuidParam(a, "budget"),
        input,
        c.actor,
        c.correlationId,
      )
      c.deps.onEventAppended?.()
      return json(200, { budget }, c.correlationId)
    }
    return notFound()
  }

  if (area === "reservations") {
    if (a === undefined && m === "POST") {
      writer()
      const input = await body(c.req, ReservationInput)
      const up = c.deps.upstream
      if (upstreamProject !== null) {
        // The node that owns the budgets decides first. Without its answer nothing is
        // granted: a limit nobody could check is not a limit.
        if (up === undefined) {
          throw new WarrenError(503, "upstream_not_configured", "this node has no upstream set")
        }
        const taken = await reserveUpstream(up, upstreamProject, input)
        if (taken.outcome === "unreachable") {
          // It may have granted and only the answer was lost. Ask for it back without
          // waiting; if that fails too, the capacity returns when the reservation expires.
          void releaseUpstream(up, upstreamProject, input.id)
          throw new WarrenError(
            503,
            "upstream_unreachable",
            "the node that owns this project's budgets did not answer",
          )
        }
        if (taken.outcome === "refused") {
          throw new WarrenError(
            502,
            "upstream_refused",
            `the upstream node answered ${taken.status} (${taken.code})`,
          )
        }
        if (taken.outcome === "denied") {
          return json(
            409,
            {
              error: {
                code: "budget_exceeded",
                message: "a budget on the upstream node does not allow this execution",
              },
              denials: taken.denials,
              upstream: true,
            },
            c.correlationId,
          )
        }
      }
      const federated = upstreamProject !== null
      const outcome = await reserve(sql, projectId, c.actor, input, c.correlationId, federated)
      c.deps.onEventAppended?.()
      // Refused here after the upstream agreed: give its capacity back.
      if (!outcome.granted && federated) await releaseUpstream(up!, upstreamProject, input.id)
      if (!outcome.granted) {
        return json(
          409,
          {
            error: { code: "budget_exceeded", message: "a budget does not allow this execution" },
            denials: outcome.denials,
          },
          c.correlationId,
        )
      }
      return json(201, outcome, c.correlationId)
    }
    if (a !== undefined && (b === "settle" || b === "release") && m === "POST") {
      writer()
      const closed = await closeReservation(
        c.deps.sql,
        projectId,
        uuidParam(a, "reservation"),
        c.actor,
        b === "settle" ? "settled" : "released",
        c.correlationId,
      )
      c.deps.onEventAppended?.()
      c.deps.onUpstreamQueued?.()
      return json(200, closed, c.correlationId)
    }
    return notFound()
  }

  if (b !== undefined) return notFound()
  if (a === undefined && m === "POST") {
    writer()
    const input = await body(c.req, UsageInput)
    // Reporting for someone else would let an agent hide its own consumption.
    if (input.agentId !== undefined && input.agentId !== c.actor.id && c.actor.kind !== "service") {
      throw new WarrenError(403, "forbidden", "only a service may report usage for another actor")
    }
    const r = await recordUsage(c.deps.sql, projectId, c.actor, input, c.correlationId)
    let taskStopped: string[] = []
    if (r.outcome !== "duplicate" && r.record.taskId !== null) {
      // A task that has used up its own budget is told to stop.
      taskStopped = await exhaustedTaskBudgets(c.deps.sql, projectId, r.record.taskId)
      if (taskStopped.length > 0) {
        const cancel = await requestCancel(c.deps.sql, projectId, r.record.taskId, SYSTEM, {
          reason: "task_budget_exhausted",
          budgets: taskStopped,
        })
        if (cancel.notify !== null)
          c.deps.hub?.cancel(cancel.notify.workerId, cancel.notify.leaseId)
      }
    }
    if (r.outcome !== "duplicate") {
      c.deps.onEventAppended?.()
      c.deps.onUpstreamQueued?.()
    }
    return json(
      r.outcome === "created" ? 201 : 200,
      { usage: r.record, outcome: r.outcome, taskStoppedByBudgets: taskStopped },
      c.correlationId,
    )
  }
  if (a === "summary" && m === "GET") {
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
