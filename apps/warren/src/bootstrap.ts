import type { SQL } from "bun"

const BOOTSTRAP_NAME = "bootstrap-admin"

/**
 * Makes sure the bootstrap admin actor exists and accepts the configured token hash.
 * Repeatable: the same hash changes nothing. A different hash is added alongside the old
 * one; revoke old tokens explicitly.
 */
export async function ensureBootstrapAdmin(sql: SQL, tokenSha256: string): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`
      INSERT INTO actor (id, kind, name, is_admin)
      VALUES (${Bun.randomUUIDv7()}, 'service', ${BOOTSTRAP_NAME}, true)
      ON CONFLICT (name) DO NOTHING`
    await tx`
      INSERT INTO actor_token (token_sha256, actor_id)
      SELECT ${tokenSha256}, id FROM actor WHERE name = ${BOOTSTRAP_NAME}
      ON CONFLICT (token_sha256) DO NOTHING`
  })
}
