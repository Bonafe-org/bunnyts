import type { SQL } from "bun"
import type { Actor, ActorKind } from "./domain/actor.ts"
import type { Role } from "./domain/project.ts"
import { WarrenError } from "./errors.ts"

const TOKEN_PREFIX = "wrn_"

export function hashToken(token: string): string {
  return new Bun.CryptoHasher("sha256").update(token).digest("hex")
}

/** A new random token. Returned to the caller once; only its hash is stored. */
export function generateToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return TOKEN_PREFIX + Buffer.from(bytes).toString("base64url")
}

function bearer(req: Request): string | null {
  const header = req.headers.get("authorization")
  if (header === null) return null
  const match = /^Bearer ([A-Za-z0-9_-]{20,200})$/.exec(header)
  return match?.[1] ?? null
}

/**
 * Resolves the caller. Tokens are looked up by their sha256, so the database compares
 * hashes, never the secret. Missing, unknown, expired, revoked and disabled all give the
 * same 401.
 */
export async function authenticate(sql: SQL, req: Request): Promise<Actor> {
  const token = bearer(req)
  if (token === null) throw new WarrenError(401, "unauthenticated", "authentication required")
  const rows = (await sql`
    SELECT a.id, a.kind, a.name, a.is_admin
    FROM actor_token t JOIN actor a ON a.id = t.actor_id
    WHERE t.token_sha256 = ${hashToken(token)}
      AND t.revoked_at IS NULL
      AND (t.expires_at IS NULL OR t.expires_at > now())
      AND a.disabled_at IS NULL`) as {
    id: string
    kind: ActorKind
    name: string
    is_admin: boolean
  }[]
  const row = rows[0]
  if (row === undefined) throw new WarrenError(401, "unauthenticated", "authentication required")
  return { id: row.id, kind: row.kind, name: row.name, isAdmin: row.is_admin }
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
