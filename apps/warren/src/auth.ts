import type { SQL } from "bun"
import type { Actor, ActorKind } from "./domain/actor.ts"
import type { Role } from "./domain/project.ts"
import { WarrenError } from "./errors.ts"
import type { FailedAuthLimiter } from "./http/throttle.ts"

const TOKEN_PREFIX = "wrn_"

export function hashToken(token: string): string {
  return new Bun.CryptoHasher("sha256").update(token).digest("hex")
}

/** A new random token. Returned to the caller once; only its hash is stored. */
export function generateToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return TOKEN_PREFIX + Buffer.from(bytes).toString("base64url")
}

/** The limiter and the address it should count this request against. */
export interface AuthGuard {
  readonly limiter: FailedAuthLimiter
  readonly address: string
}

const unauthenticated = (): WarrenError =>
  new WarrenError(401, "unauthenticated", "authentication required")

/**
 * Resolves the caller. Tokens are looked up by their sha256, so the database compares
 * hashes, never the secret. Missing, unknown, expired, revoked and disabled all give the
 * same 401. The token is read from the `Authorization` header only, never from the URL.
 *
 * With a guard, an address that keeps presenting bad credentials gets 429 before its
 * credential is examined. A request with no credential at all is not counted: it is not a
 * guess.
 */
export async function authenticate(sql: SQL, req: Request, guard?: AuthGuard): Promise<Actor> {
  const header = req.headers.get("authorization")
  if (header === null) throw unauthenticated()
  if (guard !== undefined) {
    const wait = guard.limiter.blockedSeconds(guard.address)
    if (wait > 0) {
      throw new WarrenError(429, "too_many_attempts", "too many failed attempts", wait)
    }
  }
  const token = /^Bearer ([A-Za-z0-9_-]{20,200})$/.exec(header)?.[1]
  const rows =
    token === undefined
      ? []
      : ((await sql`
    SELECT a.id, a.kind, a.name, a.is_admin, a.github_login, a.github_id,
           t.expires_at, t.lease_id, k.project_id
    FROM actor_token t
    JOIN actor a ON a.id = t.actor_id
    LEFT JOIN lease l ON l.id = t.lease_id
    LEFT JOIN task k ON k.id = l.task_id
    WHERE t.token_sha256 = ${hashToken(token)}
      AND t.revoked_at IS NULL
      AND (t.expires_at IS NULL OR t.expires_at > now())
      AND a.disabled_at IS NULL
      AND (t.lease_id IS NULL OR (l.ended_at IS NULL AND l.expires_at > now()))`) as {
          id: string
          kind: ActorKind
          name: string
          is_admin: boolean
          github_login: string | null
          github_id: string | number | null
          expires_at: string | Date | null
          lease_id: string | null
          project_id: string | null
        }[])
  const row = rows[0]
  if (row === undefined) {
    guard?.limiter.fail(guard.address)
    throw unauthenticated()
  }
  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    isAdmin: row.is_admin,
    tokenExpiresAt: row.expires_at === null ? null : new Date(row.expires_at),
    ...(row.github_login !== null &&
      row.github_id !== null && {
        github: { login: row.github_login, id: Number(row.github_id) },
      }),
    ...(row.lease_id !== null &&
      row.project_id !== null && {
        // Never an admin, whatever the worker actor is.
        isAdmin: false,
        execution: { leaseId: row.lease_id, projectId: row.project_id },
      }),
  }
}

export interface ExecutionScope {
  /**
   * Also allow reading the repository index of the lease's project (ADR 0023). Off by
   * default: it lets the code a worker runs for a task see what the index holds.
   */
  readonly repositoryRead?: boolean
  /**
   * Also allow proposing tasks, and reading and cancelling the ones it proposed
   * (ADR 0028). The routes check the kind and the origin of the task.
   */
  readonly proposeTasks?: boolean
}

/**
 * What an execution credential may call: reporting usage, holding and settling budget,
 * and pacing model calls. Nothing that reads the project, creates work or manages
 * identity, unless the operator opened the repository index to it or lets it propose
 * tasks. The project in the
 * path must be the lease's own.
 */
export function executionAllows(
  method: string,
  pathname: string,
  execution: NonNullable<Actor["execution"]>,
  scope: ExecutionScope = {},
): boolean {
  const [, v, a, b, c, d, e, extra] = pathname.split("/")
  if (v !== "v1" || extra !== undefined) return false
  if (scope.proposeTasks === true && a === "projects" && b === execution.projectId) {
    if (c === "tasks") {
      if (method === "POST") return d === undefined || (d !== "" && e === "cancel")
      return method === "GET" && d !== undefined && d !== "" && e === undefined
    }
  }
  if (method === "GET") {
    // Reads only: every route that changes the index is a POST.
    return (
      scope.repositoryRead === true &&
      a === "projects" &&
      b === execution.projectId &&
      c === "repositories"
    )
  }
  if (method !== "POST") return false
  if (a === "projects" && b === execution.projectId) {
    if (c === "usage") return d === undefined
    if (c === "reservations") {
      return d === undefined || (e !== undefined && (e === "settle" || e === "release"))
    }
    return false
  }
  // The project of an admission is in its body and is checked by requireRole.
  return a === "governor" && b === "providers" && d === "admissions"
}

/** A fresh token for one lease. It stops working when the lease ends or expires. */
export async function issueExecutionToken(
  sql: SQL,
  workerId: string,
  leaseId: string,
): Promise<string> {
  const token = generateToken()
  await sql`
    INSERT INTO actor_token (token_sha256, actor_id, lease_id)
    VALUES (${hashToken(token)}, ${workerId}, ${leaseId})`
  return token
}

/** Removes the tokens of leases that are over. They already stopped working. */
export async function pruneExecutionTokens(sql: SQL): Promise<number> {
  const rows = await sql`
    DELETE FROM actor_token t USING lease l
    WHERE t.lease_id = l.id AND l.ended_at IS NOT NULL RETURNING 1`
  return rows.length
}

/**
 * The caller's role in a project; 403 for non-members. Admin status grants nothing here:
 * project access is membership only.
 */
export async function requireRole(sql: SQL, actor: Actor, projectId: string): Promise<Role> {
  if (actor.execution !== undefined && actor.execution.projectId !== projectId) {
    throw new WarrenError(403, "forbidden", "this credential is limited to its task's project")
  }
  const rows = (await sql`
    SELECT role FROM membership
    WHERE project_id = ${projectId} AND actor_id = ${actor.id}`) as { role: Role }[]
  const row = rows[0]
  if (row === undefined) throw new WarrenError(403, "forbidden", "not a member of this project")
  return row.role
}
