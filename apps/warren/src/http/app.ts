import type { SQL } from "bun"
import { z } from "zod"
import { authenticate, generateToken, hashToken, requireRole } from "../auth.ts"
import { type Actor, NewActor } from "../domain/actor.ts"
import { buildEnvelope, EventInput } from "../domain/envelope.ts"
import { canWrite, NewProject, type Project, SetMember } from "../domain/project.ts"
import { NewTask } from "../domain/task.ts"
import { WarrenError } from "../errors.ts"
import { appendEvent, listEvents } from "../events/publish.ts"
import { createTask, getTask, listWorkers, requestCancel } from "../tasks/store.ts"
import { log, withSpan } from "../telemetry.ts"

/** Largest request body accepted, in bytes. Events carry references, not artifacts. */
export const MAX_BODY_BYTES = 256 * 1024
const MAX_PAGE = 500

export interface AppDeps {
  readonly sql: SQL
  /** Called after an event commits, so the relay can publish without waiting for its tick. */
  readonly onEventAppended?: () => void
  /** Extra readiness probe (the broker). Database readiness is always checked. */
  readonly brokerReady?: () => boolean
  /** Worker connections. Without it tasks are stored but nobody is told about them. */
  readonly hub?: {
    dispatch(): Promise<void>
    cancel(workerId: string, leaseId: string): void
  }
}

const Uuid = z.uuid()

function json(status: number, body: unknown, correlationId?: string): Response {
  return Response.json(body, {
    status,
    headers: correlationId === undefined ? {} : { "x-correlation-id": correlationId },
  })
}

function uuidParam(value: string | undefined, what: string): string {
  const parsed = Uuid.safeParse(value)
  if (!parsed.success) throw new WarrenError(404, "not_found", `${what} not found`)
  return parsed.data
}

async function body<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  let raw: unknown
  try {
    const text = await req.text()
    if (Buffer.byteLength(text) > MAX_BODY_BYTES) {
      throw new WarrenError(413, "too_large", "request body too large")
    }
    raw = JSON.parse(text)
  } catch (err) {
    if (err instanceof WarrenError) throw err
    throw new WarrenError(400, "invalid_json", "request body must be JSON")
  }
  const parsed = schema.safeParse(raw)
  if (!parsed.success) {
    const where = parsed.error.issues.map((i) => i.path.join(".") || "(body)").join(", ")
    throw new WarrenError(422, "invalid_body", `invalid fields: ${where}`)
  }
  return parsed.data
}

function toProject(r: Record<string, unknown>): Project {
  return {
    id: String(r["id"]),
    slug: String(r["slug"]),
    name: String(r["name"]),
    createdBy: String(r["created_by"]),
    createdAt: new Date(r["created_at"] as string | Date).toISOString(),
  }
}

interface Ctx {
  readonly req: Request
  readonly url: URL
  readonly actor: Actor
  readonly correlationId: string
  readonly deps: AppDeps
}

async function createActor(c: Ctx): Promise<Response> {
  if (!c.actor.isAdmin) throw new WarrenError(403, "forbidden", "admin only")
  const input = await body(c.req, NewActor)
  const id = Bun.randomUUIDv7()
  const token = generateToken()
  const created = await c.deps.sql.begin(async (tx) => {
    const rows = await tx`
      INSERT INTO actor (id, kind, name) VALUES (${id}, ${input.kind}, ${input.name})
      ON CONFLICT (name) DO NOTHING RETURNING id`
    if (rows.length === 0) return false
    await tx`INSERT INTO actor_token (token_sha256, actor_id) VALUES (${hashToken(token)}, ${id})`
    return true
  })
  // A repeat can't return the token again (it isn't stored), so it is a conflict.
  if (!created) throw new WarrenError(409, "actor_exists", "an actor with this name exists")
  log("info", "actor created", {
    actorId: id,
    kind: input.kind,
    by: c.actor.id,
    correlationId: c.correlationId,
  })
  return json(201, { actor: { id, kind: input.kind, name: input.name }, token }, c.correlationId)
}

async function createProject(c: Ctx): Promise<Response> {
  const input = await body(c.req, NewProject)
  const id = Bun.randomUUIDv7()
  const result = await c.deps.sql.begin(async (tx) => {
    const rows = (await tx`
      INSERT INTO project (id, slug, name, created_by)
      VALUES (${id}, ${input.slug}, ${input.name}, ${c.actor.id})
      ON CONFLICT (slug) DO NOTHING RETURNING *`) as Record<string, unknown>[]
    const row = rows[0]
    if (row === undefined) {
      // Retried create: return the project only to someone already allowed to see it.
      const existing = (await tx`
        SELECT p.* FROM project p JOIN membership m ON m.project_id = p.id
        WHERE p.slug = ${input.slug} AND m.actor_id = ${c.actor.id}`) as Record<string, unknown>[]
      return { project: existing[0], created: false }
    }
    await tx`INSERT INTO membership (project_id, actor_id, role)
             VALUES (${id}, ${c.actor.id}, 'owner')`
    await appendEvent(
      tx,
      buildEnvelope(
        { type: "warren.project.created", schemaVersion: 1, payload: { slug: input.slug } },
        { projectId: id, actor: c.actor, correlationId: c.correlationId },
      ),
    )
    return { project: row, created: true }
  })
  if (result.project === undefined) {
    throw new WarrenError(409, "slug_taken", "project slug is already in use")
  }
  if (result.created) c.deps.onEventAppended?.()
  return json(result.created ? 201 : 200, { project: toProject(result.project) }, c.correlationId)
}

async function getProject(c: Ctx, projectId: string): Promise<Response> {
  await requireRole(c.deps.sql, c.actor, projectId)
  const rows = (await c.deps.sql`SELECT * FROM project WHERE id = ${projectId}`) as Record<
    string,
    unknown
  >[]
  return json(200, { project: toProject(rows[0]!) }, c.correlationId)
}

async function setMember(c: Ctx, projectId: string, actorId: string): Promise<Response> {
  const role = await requireRole(c.deps.sql, c.actor, projectId)
  if (role !== "owner") throw new WarrenError(403, "forbidden", "owner only")
  const input = await body(c.req, SetMember)
  const changed = await c.deps.sql.begin(async (tx) => {
    const target = await tx`SELECT 1 FROM actor WHERE id = ${actorId} AND disabled_at IS NULL`
    if (target.length === 0) throw new WarrenError(404, "not_found", "actor not found")
    // Serialise role changes per project so the last-owner check can't race.
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${projectId}, 0))`
    const current = (await tx`
      SELECT role FROM membership WHERE project_id = ${projectId} AND actor_id = ${actorId}`) as {
      role: string
    }[]
    if (current[0]?.role === input.role) return false
    if (current[0]?.role === "owner") {
      const owners = (await tx`
        SELECT count(*)::int AS n FROM membership
        WHERE project_id = ${projectId} AND role = 'owner'`) as { n: number }[]
      if ((owners[0]?.n ?? 0) <= 1) {
        throw new WarrenError(409, "last_owner", "a project must keep at least one owner")
      }
    }
    await tx`
      INSERT INTO membership (project_id, actor_id, role)
      VALUES (${projectId}, ${actorId}, ${input.role})
      ON CONFLICT (project_id, actor_id)
      DO UPDATE SET role = EXCLUDED.role, updated_at = now()`
    await appendEvent(
      tx,
      buildEnvelope(
        {
          type: "warren.membership.set",
          schemaVersion: 1,
          payload: { actorId, role: input.role, previousRole: current[0]?.role ?? null },
        },
        { projectId, actor: c.actor, correlationId: c.correlationId },
      ),
    )
    return true
  })
  if (changed) c.deps.onEventAppended?.()
  return json(200, { projectId, actorId, role: input.role }, c.correlationId)
}

async function postEvent(c: Ctx, projectId: string): Promise<Response> {
  const role = await requireRole(c.deps.sql, c.actor, projectId)
  if (!canWrite(role)) throw new WarrenError(403, "forbidden", "read-only membership")
  const input = await body(c.req, EventInput)
  if (input.type.startsWith("warren.")) {
    throw new WarrenError(422, "reserved_type", "event types under warren. are reserved")
  }
  const envelope = buildEnvelope(input, {
    projectId,
    actor: c.actor,
    correlationId: c.correlationId,
    traceparent: c.req.headers.get("traceparent") ?? undefined,
  })
  const appended = await withSpan("warren.event.append", { "warren.event.type": input.type }, () =>
    c.deps.sql.begin((tx) => appendEvent(tx, envelope)),
  )
  if (!appended.duplicate) c.deps.onEventAppended?.()
  return json(
    appended.duplicate ? 200 : 201,
    { seq: appended.seq, duplicate: appended.duplicate, event: appended.envelope },
    c.correlationId,
  )
}

async function getEvents(c: Ctx, projectId: string): Promise<Response> {
  await requireRole(c.deps.sql, c.actor, projectId)
  const after = c.url.searchParams.get("after") ?? "0"
  const limit = Number(c.url.searchParams.get("limit") ?? "100")
  if (!/^\d{1,18}$/.test(after) || !Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE) {
    throw new WarrenError(422, "invalid_query", `after must be a sequence, limit 1-${MAX_PAGE}`)
  }
  const events = await listEvents(c.deps.sql, projectId, after, limit)
  return json(200, { events, next: events.at(-1)?.seq ?? after }, c.correlationId)
}

async function postTask(c: Ctx, projectId: string): Promise<Response> {
  const role = await requireRole(c.deps.sql, c.actor, projectId)
  if (!canWrite(role)) throw new WarrenError(403, "forbidden", "read-only membership")
  const input = await body(c.req, NewTask)
  const r = await createTask(c.deps.sql, projectId, c.actor, input, c.correlationId)
  if (r.created) {
    c.deps.onEventAppended?.()
    void c.deps.hub?.dispatch()
  }
  return json(r.created ? 201 : 200, { task: r.task }, c.correlationId)
}

async function readTask(c: Ctx, projectId: string, taskId: string): Promise<Response> {
  await requireRole(c.deps.sql, c.actor, projectId)
  return json(200, { task: await getTask(c.deps.sql, projectId, taskId) }, c.correlationId)
}

async function cancelTask(c: Ctx, projectId: string, taskId: string): Promise<Response> {
  const role = await requireRole(c.deps.sql, c.actor, projectId)
  if (!canWrite(role)) throw new WarrenError(403, "forbidden", "read-only membership")
  const r = await requestCancel(c.deps.sql, projectId, taskId, c.actor)
  c.deps.onEventAppended?.()
  if (r.notify !== null) c.deps.hub?.cancel(r.notify.workerId, r.notify.leaseId)
  return json(200, { task: r.task }, c.correlationId)
}

async function getWorkers(c: Ctx, projectId: string): Promise<Response> {
  await requireRole(c.deps.sql, c.actor, projectId)
  return json(200, { workers: await listWorkers(c.deps.sql, projectId) }, c.correlationId)
}

async function route(c: Ctx): Promise<Response> {
  const [, v, a, b, d, e, f, extra] = c.url.pathname.split("/")
  const m = c.req.method
  if (v !== "v1" || extra !== undefined) throw new WarrenError(404, "not_found", "not found")

  if (a === "actors" && b === undefined && m === "POST") return createActor(c)
  if (a === "projects") {
    if (b === undefined && m === "POST") return createProject(c)
    if (b !== undefined) {
      const projectId = uuidParam(b, "project")
      if (d === "tasks" && e !== undefined && f === "cancel" && m === "POST") {
        return cancelTask(c, projectId, uuidParam(e, "task"))
      }
      if (f !== undefined) throw new WarrenError(404, "not_found", "not found")
      if (d === undefined && m === "GET") return getProject(c, projectId)
      if (d === "events" && e === undefined && m === "POST") return postEvent(c, projectId)
      if (d === "events" && e === undefined && m === "GET") return getEvents(c, projectId)
      if (d === "members" && e !== undefined && m === "PUT") {
        return setMember(c, projectId, uuidParam(e, "actor"))
      }
      if (d === "tasks" && e === undefined && m === "POST") return postTask(c, projectId)
      if (d === "tasks" && e !== undefined && m === "GET") {
        return readTask(c, projectId, uuidParam(e, "task"))
      }
      if (d === "workers" && e === undefined && m === "GET") return getWorkers(c, projectId)
    }
  }
  throw new WarrenError(404, "not_found", "not found")
}

/** The whole HTTP surface as one function, so tests can call it without a socket. */
export function createApp(deps: AppDeps): (req: Request) => Promise<Response> {
  return async (req) => {
    const url = new URL(req.url)
    const given = Uuid.safeParse(req.headers.get("x-correlation-id"))
    const correlationId = given.success ? given.data : Bun.randomUUIDv7()
    const started = performance.now()
    let res: Response
    try {
      if (req.method === "GET" && url.pathname === "/healthz") {
        res = json(200, { status: "ok" })
      } else if (req.method === "GET" && url.pathname === "/readyz") {
        const backlog = (await deps.sql`
          SELECT count(*)::int AS pending,
                 coalesce(extract(epoch FROM now() - min(e.recorded_at)), 0)::float AS oldest
          FROM outbox o JOIN event_log e ON e.seq = o.seq
          WHERE o.published_at IS NULL`) as { pending: number; oldest: number }[]
        const broker = deps.brokerReady?.() ?? true
        res = json(broker ? 200 : 503, {
          database: true,
          broker,
          outbox: {
            pending: backlog[0]?.pending ?? 0,
            oldestSeconds: Math.round(backlog[0]?.oldest ?? 0),
          },
        })
      } else {
        const actor = await authenticate(deps.sql, req)
        res = await withSpan(
          "warren.http",
          { "http.request.method": req.method, "url.path": url.pathname },
          () => route({ req, url, actor, correlationId, deps }),
        )
      }
    } catch (err) {
      if (err instanceof WarrenError) {
        res = json(err.status, { error: { code: err.code, message: err.message } }, correlationId)
      } else {
        log("error", "unhandled error", { correlationId, error: (err as Error).name })
        const status = url.pathname === "/readyz" ? 503 : 500
        res = json(
          status,
          { error: { code: "internal", message: "internal error" } },
          correlationId,
        )
      }
    }
    log("info", "request", {
      method: req.method,
      path: url.pathname,
      status: res.status,
      ms: Math.round(performance.now() - started),
      correlationId,
    })
    return res
  }
}
