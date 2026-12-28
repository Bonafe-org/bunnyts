import type { SQL } from "bun"
import { recordAudit, tokenFingerprint } from "./audit.ts"

const BOOTSTRAP_NAME = "bootstrap-admin"

/**
 * Makes sure the bootstrap admin actor exists and accepts the configured token hash.
 * Repeatable: the same hash changes nothing. A different hash is added alongside the old
 * one; revoke old tokens explicitly. What it adds goes into the identity audit trail,
 * with nobody as the author: the server did it from its configuration.
 */
export async function ensureBootstrapAdmin(sql: SQL, tokenSha256: string): Promise<void> {
  await sql.begin(async (tx) => {
    const created = await tx`
      INSERT INTO actor (id, kind, name, is_admin)
      VALUES (${Bun.randomUUIDv7()}, 'service', ${BOOTSTRAP_NAME}, true)
      ON CONFLICT (name) DO NOTHING RETURNING id`
    const added = (await tx`
      INSERT INTO actor_token (token_sha256, actor_id)
      SELECT ${tokenSha256}, id FROM actor WHERE name = ${BOOTSTRAP_NAME}
      ON CONFLICT (token_sha256) DO NOTHING RETURNING actor_id`) as { actor_id: string }[]
    const actorId = added[0]?.actor_id
    if (actorId === undefined) return
    await recordAudit(tx, {
      action: created.length > 0 ? "actor.created" : "token.issued",
      by: null,
      actorId,
      detail: {
        ...(created.length > 0 && { kind: "service", name: BOOTSTRAP_NAME, admin: true }),
        tokenFingerprint: tokenFingerprint(tokenSha256),
        source: "configuration",
      },
    })
  })
}
