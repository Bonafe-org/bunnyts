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
    SELECT a.id, a.kind, a.name, a.is_admin, t.expires_at
    FROM actor_token t JOIN actor a ON a.id = t.actor_id
    WHERE t.token_sha256 = ${hashToken(token)}
      AND t.revoked_at IS NULL
      AND (t.expires_at IS NULL OR t.expires_at > now())
      AND a.disabled_at IS NULL`) as {
          id: string
          kind: ActorKind
          name: string
          is_admin: boolean
          expires_at: string | Date | null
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
  }
}

/**
 * The caller's role in a project; 403 for non-members. Admin status grants nothing here:
 * project access is membership only.
 */
export async function requireRole(sql: SQL, actor: Actor, projectId: string): Promise<Role> {
  const rows = (await sql`
    SELECT role FROM membership
    WHERE project_id = ${projectId} AND actor_id = ${actor.id}`) as { role: Role }[]
  const row = rows[0]
  if (row === undefined) throw new WarrenError(403, "forbidden", "not a member of this project")
  return row.role
}
