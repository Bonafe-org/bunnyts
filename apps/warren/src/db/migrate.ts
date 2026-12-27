import { readdir } from "node:fs/promises"
import { join } from "node:path"
import { SQL } from "bun"
import { loadConfig } from "../config.ts"
import { reveal } from "../redacted.ts"

const MIGRATIONS_DIR = join(import.meta.dir, "migrations")
/** Arbitrary constant: serialises concurrent migrators. */
const LOCK_KEY = 7_239_001

export interface MigrationResult {
  readonly applied: readonly string[]
  readonly skipped: readonly string[]
}

function sha256(text: string): string {
  return new Bun.CryptoHasher("sha256").update(text).digest("hex")
}

/**
 * Applies every `NNNN_name.sql` not yet recorded, in order, inside one transaction.
 * Safe to run repeatedly and concurrently. Refuses to continue if an applied file changed.
 */
export async function migrate(sql: SQL, dir: string = MIGRATIONS_DIR): Promise<MigrationResult> {
  const files = (await readdir(dir)).filter((f) => /^\d{4}_[a-z0-9_]+\.sql$/.test(f)).sort()
  const applied: string[] = []
  const skipped: string[] = []

  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(${LOCK_KEY})`
    await tx`
      CREATE TABLE IF NOT EXISTS schema_migration (
        version    integer PRIMARY KEY,
        name       text NOT NULL,
        checksum   text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`
    const rows = (await tx`SELECT version, checksum FROM schema_migration`) as {
      version: number
      checksum: string
    }[]
    const done = new Map(rows.map((r) => [r.version, r.checksum]))

    for (const file of files) {
      const version = Number(file.slice(0, 4))
      const text = await Bun.file(join(dir, file)).text()
      // Line endings differ between checkouts; the checksum must not.
      const checksum = sha256(text.replaceAll("\r\n", "\n"))
      const existing = done.get(version)
      if (existing !== undefined) {
        if (existing !== checksum) {
          throw new Error(`migration ${file} was modified after being applied`)
        }
        skipped.push(file)
        continue
      }
      await tx.unsafe(text)
      await tx`INSERT INTO schema_migration (version, name, checksum)
               VALUES (${version}, ${file}, ${checksum})`
      applied.push(file)
    }
  })
  return { applied, skipped }
}

if (import.meta.main) {
  const sql = new SQL(reveal(loadConfig().databaseUrl))
  try {
    const r = await migrate(sql)
    console.log(JSON.stringify({ msg: "migrations", applied: r.applied, skipped: r.skipped }))
  } finally {
    await sql.close()
  }
}
