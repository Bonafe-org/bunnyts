import { listAudit, recordAudit, tokenFingerprint } from "../audit.ts"
import { authenticate, executionAllows, generateToken, hashToken, requireRole } from "../auth.ts"
import { type Actor, GithubProof, NewActor, NewToken } from "../domain/actor.ts"
import { buildEnvelope, EventInput } from "../domain/envelope.ts"
import { canWrite, NewProject, type Project, SetMember, SetRepository } from "../domain/project.ts"
import { Decision, NewTask } from "../domain/task.ts"
import { WarrenError } from "../errors.ts"
import { governorProjectRoute, governorRoute } from "../governor/routes.ts"
import { appendEvent, listEvents } from "../events/publish.ts"
import { NewIntervention } from "../interventions/domain.ts"
import { sendIntervention } from "../interventions/store.ts"
import {
  createTask,
  decideTask,
  getTask,
  listWorkers,
  requestCancel,
  taskOfLease,
} from "../tasks/store.ts"
import { knowledgeRoute } from "../knowledge/routes.ts"
import { repositoryRoute } from "../repository/routes.ts"
import { log, scrub, withSpan } from "../telemetry.ts"
import {
  type AppDeps,
  body,
  type Ctx,
  errorResponse,
  json,
  MAX_BODY_BYTES,
  MAX_PAGE,
  UNKNOWN_ADDRESS,
  Uuid,
  uuidParam,
} from "./shared.ts"

export { type AppDeps, MAX_BODY_BYTES }

function toProject(r: Record<string, unknown>): Project {
  return {
    id: String(r["id"]),
    slug: String(r["slug"]),
    name: String(r["name"]),
    createdBy: String(r["created_by"]),
    createdAt: new Date(r["created_at"] as string | Date).toISOString(),
    repository: (r["repository"] as string | null | undefined) ?? null,
  }
}

/**
 * Reads the one body that is a credential by design. The ordinary reader refuses
 * anything that looks like one, because what it reads gets stored; this value is used
 * once to ask GitHub and then dropped.
 */
async function githubProof(req: Request): Promise<string> {
  let raw: unknown
  try {
    const text = await req.text()
    if (Buffer.byteLength(text) > 2048) {
      throw new WarrenError(413, "too_large", "request body too large")
    }
    raw = JSON.parse(text)
  } catch (err) {
    if (err instanceof WarrenError) throw err
    throw new WarrenError(400, "invalid_json", "request body must be JSON")
  }
  const parsed = GithubProof.safeParse(raw)
  if (!parsed.success) throw new WarrenError(422, "invalid_body", "invalid fields: token")
  return parsed.data.token
}

/**
 * Links the caller to the GitHub account whose token it presents (ADR 0027). Only for
 * oneself: holding the Warren token and the GitHub token together is the proof. A
 * token GitHub refuses counts as a failed guess, so this cannot be used to try tokens.
 */
async function linkGithub(c: Ctx, actorId: string): Promise<Response> {
  if (c.actor.id !== actorId || c.actor.execution !== undefined) {
    throw new WarrenError(403, "forbidden", "an actor links its own account only")
  }
  const github = c.deps.github
  if (github === undefined) {
    throw new WarrenError(404, "not_found", "GitHub identity is not enabled on this node")
  }
  const wait = c.deps.authLimiter?.blockedSeconds(c.address) ?? 0
  if (wait > 0) throw new WarrenError(429, "too_many_attempts", "too many failed attempts", wait)
  const account = await github.verify(await githubProof(c.req))
  if (account === null) {
    c.deps.authLimiter?.fail(c.address)
    throw new WarrenError(422, "github_rejected", "GitHub did not accept that token")
  }
  await c.deps.sql.begin(async (tx) => {
    await tx`
      UPDATE actor
      SET github_login = ${account.login}, github_id = ${account.id}, github_verified_at = now()
      WHERE id = ${actorId}`
    await recordAudit(tx, {
      action: "github.linked",
      by: c.actor.id,
      actorId,
      detail: { login: account.login, id: account.id },
      correlationId: c.correlationId,
    })
  })
  log("info", "github linked", { actorId, correlationId: c.correlationId })
  return json(200, { github: account }, c.correlationId)
}

/** Who the token belongs to. The way a client learns its own id. */
function whoAmI(c: Ctx): Response {
  const { id, kind, name, isAdmin, github } = c.actor
  return json(200, { actor: { id, kind, name, isAdmin, github: github ?? null } }, c.correlationId)
}

/** Sets or clears the project's repository. Owners only; recorded as an event. */
async function setRepository(c: Ctx, projectId: string): Promise<Response> {
  const role = await requireRole(c.deps.sql, c.actor, projectId)
  if (role !== "owner") throw new WarrenError(403, "forbidden", "owner only")
  const input = await body(c.req, SetRepository)
  const project = await c.deps.sql.begin(async (tx) => {
    const before = (await tx`
      SELECT repository FROM project WHERE id = ${projectId} FOR UPDATE`) as {
      repository: string | null
    }[]
    const previous = before[0]!.repository
    const rows = (await tx`
      UPDATE project SET repository = ${input.repository}
      WHERE id = ${projectId} RETURNING *`) as Record<string, unknown>[]
    if (previous !== input.repository) {
      await appendEvent(
        tx,
        buildEnvelope(
          {
            type: "warren.project.repository_set",
            schemaVersion: 1,
            payload: { repository: input.repository, previous },
          },
          { projectId, actor: c.actor, correlationId: c.correlationId },
        ),
      )
    }
    return rows[0]!
  })
  c.deps.onEventAppended?.()
  return json(200, { project: toProject(project) }, c.correlationId)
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
    const hash = hashToken(token)
    await tx`INSERT INTO actor_token (token_sha256, actor_id) VALUES (${hash}, ${id})`
    await recordAudit(tx, {
      action: "actor.created",
      by: c.actor.id,
      actorId: id,
      detail: { kind: input.kind, name: input.name, tokenFingerprint: tokenFingerprint(hash) },
      correlationId: c.correlationId,
    })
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

/** A new token for an actor: by an admin, or by the actor for itself. Shown once. */
async function issueToken(c: Ctx, actorId: string): Promise<Response> {
  if (!c.actor.isAdmin && c.actor.id !== actorId) {
    throw new WarrenError(403, "forbidden", "admin or the actor itself only")
  }
  const input = await body(c.req, NewToken)
  // A token used on itself cannot outlive itself: otherwise a stolen short-lived token
  // could be traded for one that never expires.
  const own = c.actor.id === actorId ? (c.actor.tokenExpiresAt ?? null) : null
  const ownSeconds = own === null ? null : Math.floor((own.getTime() - Date.now()) / 1000)
  if (ownSeconds !== null && ownSeconds < 1) {
    throw new WarrenError(401, "unauthenticated", "authentication required")
  }
  const expiresInSeconds =
    ownSeconds === null
      ? (input.expiresInSeconds ?? null)
      : Math.min(input.expiresInSeconds ?? ownSeconds, ownSeconds)
  const token = generateToken()
  const hash = hashToken(token)
  const out = await c.deps.sql.begin(async (tx) => {
    const actor =
      await tx`SELECT 1 FROM actor WHERE id = ${actorId} AND disabled_at IS NULL FOR UPDATE`
    if (actor.length === 0) throw new WarrenError(404, "not_found", "actor not found")
    const rows = (await tx`
      INSERT INTO actor_token (token_sha256, actor_id, expires_at)
      VALUES (${hash}, ${actorId},
              ${expiresInSeconds}::int * interval '1 second' + now())
      RETURNING expires_at`) as { expires_at: string | null }[]
    const revoked = input.revokeOthers
      ? await tx`
          UPDATE actor_token SET revoked_at = now()
          WHERE actor_id = ${actorId} AND token_sha256 <> ${hash} AND revoked_at IS NULL
          RETURNING 1`
      : []
    const expiresAt =
      rows[0]!.expires_at === null ? null : new Date(rows[0]!.expires_at).toISOString()
    await recordAudit(tx, {
      action: "token.issued",
      by: c.actor.id,
      actorId,
      detail: { tokenFingerprint: tokenFingerprint(hash), expiresAt },
      correlationId: c.correlationId,
    })
    if (revoked.length > 0) {
      await recordAudit(tx, {
        action: "tokens.revoked",
        by: c.actor.id,
        actorId,
        detail: { count: revoked.length, keptFingerprint: tokenFingerprint(hash) },
        correlationId: c.correlationId,
      })
    }
    return { expiresAt, revoked: revoked.length }
  })
  // A socket opened with a revoked token must not outlive it.
  if (out.revoked > 0) c.deps.hub?.disconnect?.(actorId)
  log("info", "token issued", {
    actorId,
    by: c.actor.id,
    revokedOthers: out.revoked,
    correlationId: c.correlationId,
  })
  return json(
    201,
    {
      token,
      expiresAt: out.expiresAt,
      revokedTokens: out.revoked,
    },
    c.correlationId,
  )
}

/** Stops an actor from authenticating at all. Admin only, and not on yourself. */
async function disableActor(c: Ctx, actorId: string): Promise<Response> {
  if (!c.actor.isAdmin) throw new WarrenError(403, "forbidden", "admin only")
  if (c.actor.id === actorId)
    throw new WarrenError(409, "self_disable", "you cannot disable yourself")
  await c.deps.sql.begin(async (tx) => {
    const rows = (await tx`
      SELECT disabled_at FROM actor WHERE id = ${actorId} FOR UPDATE`) as {
      disabled_at: unknown
    }[]
    if (rows.length === 0) throw new WarrenError(404, "not_found", "actor not found")
    // A repeat changes nothing and is not a second entry in the trail.
    if (rows[0]!.disabled_at !== null) return
    await tx`UPDATE actor SET disabled_at = now() WHERE id = ${actorId}`
    await recordAudit(tx, {
      action: "actor.disabled",
      by: c.actor.id,
      actorId,
      correlationId: c.correlationId,
    })
  })
  c.deps.hub?.disconnect?.(actorId)
  log("info", "actor disabled", { actorId, by: c.actor.id, correlationId: c.correlationId })
  return json(200, { actor: { id: actorId, disabled: true } }, c.correlationId)
}

/** The identity audit trail, oldest first. Admin only: it names every actor. */
async function getAudit(c: Ctx): Promise<Response> {
  if (!c.actor.isAdmin) throw new WarrenError(403, "forbidden", "admin only")
  const after = c.url.searchParams.get("after") ?? "0"
  const limit = Number(c.url.searchParams.get("limit") ?? "100")
  const actor = c.url.searchParams.get("actor")
  const actorId = actor === null ? undefined : Uuid.safeParse(actor)
  if (
    !/^\d{1,18}$/.test(after) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > MAX_PAGE ||
    actorId?.success === false
  ) {
    throw new WarrenError(
      422,
      "invalid_query",
      `after must be a sequence, limit 1-${MAX_PAGE}, actor an id`,
    )
  }
  const records = await listAudit(c.deps.sql, after, limit, actorId?.data)
  return json(200, { records, next: records.at(-1)?.seq ?? after }, c.correlationId)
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

const proposable = (c: Ctx, kind: string): boolean =>
  c.deps.executionProposeKinds?.includes(kind) === true

/**
 * An execution sees only tasks of the kinds it may propose, from its own line of work.
 * Anything else looks like it does not exist.
 */
async function ownTaskOnly(c: Ctx, projectId: string, taskId: string): Promise<void> {
  if (c.actor.execution === undefined) return
  const parent = await taskOfLease(c.deps.sql, c.actor.execution.leaseId)
  const task = await getTask(c.deps.sql, projectId, taskId)
  if (task.correlationId !== parent.correlationId || !proposable(c, task.kind)) {
    throw new WarrenError(404, "not_found", "task not found")
  }
}

async function postTask(c: Ctx, projectId: string): Promise<Response> {
  const role = await requireRole(c.deps.sql, c.actor, projectId)
  if (!canWrite(role)) throw new WarrenError(403, "forbidden", "read-only membership")
  const input = await body(c.req, NewTask)
  let correlationId = c.correlationId
  let parentTaskId: string | undefined
  if (c.actor.execution !== undefined) {
    if (!proposable(c, input.kind)) {
      throw new WarrenError(403, "forbidden", "an execution may not propose this kind of task")
    }
    // The new task belongs to the same line of work, whatever the request's header says.
    const parent = await taskOfLease(c.deps.sql, c.actor.execution.leaseId)
    correlationId = parent.correlationId
    parentTaskId = parent.id
  }
  const r = await createTask(c.deps.sql, projectId, c.actor, input, correlationId, parentTaskId)
  if (r.created) {
    c.deps.onEventAppended?.()
    void c.deps.hub?.dispatch()
  }
  return json(r.created ? 201 : 200, { task: r.task }, c.correlationId)
}

async function readTask(c: Ctx, projectId: string, taskId: string): Promise<Response> {
  await requireRole(c.deps.sql, c.actor, projectId)
  await ownTaskOnly(c, projectId, taskId)
  return json(200, { task: await getTask(c.deps.sql, projectId, taskId) }, c.correlationId)
}

async function cancelTask(c: Ctx, projectId: string, taskId: string): Promise<Response> {
  const role = await requireRole(c.deps.sql, c.actor, projectId)
  if (!canWrite(role)) throw new WarrenError(403, "forbidden", "read-only membership")
  await ownTaskOnly(c, projectId, taskId)
  const r = await requestCancel(c.deps.sql, projectId, taskId, c.actor)
  c.deps.onEventAppended?.()
  if (r.notify !== null) c.deps.hub?.cancel(r.notify.workerId, r.notify.leaseId)
  return json(200, { task: r.task }, c.correlationId)
}

async function decide(
  c: Ctx,
  projectId: string,
  taskId: string,
  decision: "approved" | "rejected",
): Promise<Response> {
  const role = await requireRole(c.deps.sql, c.actor, projectId)
  if (!canWrite(role)) throw new WarrenError(403, "forbidden", "read-only membership")
  // A decision needs no body; a note is optional.
  const { note } = c.req.body === null ? {} : await body(c.req, Decision)
  const r = await decideTask(c.deps.sql, projectId, taskId, c.actor, decision, note ?? null)
  if (r.changed) {
    c.deps.onEventAppended?.()
    if (decision === "approved") void c.deps.hub?.dispatch()
  }
  return json(200, { task: r.task }, c.correlationId)
}

async function intervene(c: Ctx, projectId: string): Promise<Response> {
  const role = await requireRole(c.deps.sql, c.actor, projectId)
  if (!canWrite(role)) throw new WarrenError(403, "forbidden", "read-only membership")
  // Before the body is read: who may speak is not a property of what is said.
  if (c.actor.kind !== "human") {
    throw new WarrenError(403, "forbidden", "only a person can intervene")
  }
  const input = await body(c.req, NewIntervention)
  const sent = await sendIntervention(c.deps.sql, projectId, c.actor, input, c.correlationId)
  if (!sent.duplicate) c.deps.onEventAppended?.()
  return json(
    sent.duplicate ? 200 : 201,
    { intervention: sent.intervention, seq: sent.seq, duplicate: sent.duplicate },
    c.correlationId,
  )
}

/**
 * Who is in the project. Any member may ask, a reader included: the same people are
 * already named in the project's events. Disabled actors are left out; they cannot act
 * or be written to.
 */
async function getMembers(c: Ctx, projectId: string): Promise<Response> {
  await requireRole(c.deps.sql, c.actor, projectId)
  const members = (await c.deps.sql`
    SELECT a.id, a.kind, a.name, m.role, a.github_login, a.github_id
    FROM membership m JOIN actor a ON a.id = m.actor_id
    WHERE m.project_id = ${projectId} AND a.disabled_at IS NULL
    ORDER BY a.name`) as {
    id: string
    kind: string
    name: string
    role: string
    github_login: string | null
    github_id: string | number | null
  }[]
  return json(
    200,
    {
      members: members.map((m) => ({
        actorId: m.id,
        kind: m.kind,
        name: m.name,
        role: m.role,
        github:
          m.github_login === null || m.github_id === null
            ? null
            : { login: m.github_login, id: Number(m.github_id) },
      })),
    },
    c.correlationId,
  )
}

async function getWorkers(c: Ctx, projectId: string): Promise<Response> {
  await requireRole(c.deps.sql, c.actor, projectId)
  return json(200, { workers: await listWorkers(c.deps.sql, projectId) }, c.correlationId)
}

async function route(c: Ctx): Promise<Response> {
  const segments = c.url.pathname.split("/")
  const [, v, a, b, d, e, f, extra] = segments
  const m = c.req.method
  // The repository index nests deeper than the rest, so it takes the path as it is.
  if (v === "v1" && a === "projects" && b !== undefined && d === "repositories") {
    return repositoryRoute(c, uuidParam(b, "project"), segments.slice(5))
  }
  if (v !== "v1" || extra !== undefined) throw new WarrenError(404, "not_found", "not found")

  if (a === "actors" && b === undefined && m === "POST") return createActor(c)
  if (a === "actors" && b !== undefined && e === undefined && m === "POST") {
    if (d === "tokens") return issueToken(c, uuidParam(b, "actor"))
    if (d === "disable") return disableActor(c, uuidParam(b, "actor"))
    if (d === "github") return linkGithub(c, uuidParam(b, "actor"))
  }
  if (a === "me" && b === undefined && m === "GET") return whoAmI(c)
  if (a === "audit" && b === undefined && m === "GET") return getAudit(c)
  if (a === "governor") return governorRoute(c, [b, d, e, f])
  if (a === "projects") {
    if (b === undefined && m === "POST") return createProject(c)
    if (b !== undefined) {
      const projectId = uuidParam(b, "project")
      if (d === "tasks" && e !== undefined && m === "POST" && (f === "approve" || f === "reject")) {
        return decide(c, projectId, uuidParam(e, "task"), f === "approve" ? "approved" : "rejected")
      }
      if (d === "tasks" && e !== undefined && f === "cancel" && m === "POST") {
        return cancelTask(c, projectId, uuidParam(e, "task"))
      }
      if (d === "knowledge" || d === "experiments") {
        return knowledgeRoute(c, projectId, [d, e, f])
      }
      if (d === "usage" || d === "budgets" || d === "reservations" || d === "upstream") {
        return governorProjectRoute(c, projectId, [d, e, f])
      }
      if (f !== undefined) throw new WarrenError(404, "not_found", "not found")
      if (d === undefined && m === "GET") return getProject(c, projectId)
      if (d === "events" && e === undefined && m === "POST") return postEvent(c, projectId)
      if (d === "events" && e === undefined && m === "GET") return getEvents(c, projectId)
      if (d === "interventions" && e === undefined && m === "POST") return intervene(c, projectId)
      if (d === "members" && e === undefined && m === "GET") return getMembers(c, projectId)
      if (d === "repository" && e === undefined && m === "PUT") {
        return setRepository(c, projectId)
      }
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
/**
 * People and agents act for someone, so they must say who on GitHub. Workers and
 * services are machines with no account of their own.
 */
function needsGithub(actor: Actor): boolean {
  return (actor.kind === "human" || actor.kind === "agent") && actor.github === undefined
}

/** What an actor without a linked account may call: asking who it is, and linking. */
function isOwnGithubLink(method: string, pathname: string, actorId: string): boolean {
  if (method === "GET" && pathname === "/v1/me") return true
  return method === "POST" && pathname === `/v1/actors/${actorId}/github`
}

export function createApp(deps: AppDeps): (req: Request, address?: string) => Promise<Response> {
  return async (req, address = UNKNOWN_ADDRESS) => {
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
        const guard =
          deps.authLimiter === undefined ? undefined : { limiter: deps.authLimiter, address }
        const actor = await authenticate(deps.sql, req, guard)
        if (
          actor.execution !== undefined &&
          !executionAllows(req.method, url.pathname, actor.execution, {
            repositoryRead: deps.executionRepositoryRead === true,
            proposeTasks: (deps.executionProposeKinds?.length ?? 0) > 0,
          })
        ) {
          throw new WarrenError(403, "forbidden", "not available to an execution credential")
        }
        if (
          deps.github?.required === true &&
          needsGithub(actor) &&
          !isOwnGithubLink(req.method, url.pathname, actor.id)
        ) {
          throw new WarrenError(
            403,
            "github_identity_required",
            "link a GitHub account first: POST /v1/actors/<your id>/github",
          )
        }
        res = await withSpan(
          "warren.http",
          { "http.request.method": req.method, "url.path": scrub(url.pathname) },
          () => route({ req, address, url, actor, correlationId, deps }),
        )
      }
    } catch (err) {
      if (err instanceof WarrenError) {
        res = errorResponse(err, correlationId)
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
      // Who is being refused: needed to act on guessing, not kept for ordinary requests.
      ...((res.status === 401 || res.status === 429) && { address }),
    })
    return res
  }
}
