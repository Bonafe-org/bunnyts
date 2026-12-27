/**
 * bun:sqlite-backed CacheStore. Persistent, zero-dependency, ~10k rps.
 *
 *   import { sqliteCache } from "@bunnyts/cache/sqlite"
 *   const store = sqliteCache({ path: "./cache.sqlite" })
 *   use(cache({ maxAge: 60, store }))
 *
 * The schema is WAL-mode, synchronous=NORMAL, with a size/entry cap.
 * Sweeps happen on read (lazy) and on `.sweep()` (manual).
 */

import { Database } from "bun:sqlite"
import { mkdirSync } from "node:fs"
import { dirname } from "node:path"
import type { CacheEntry, CacheStore } from "./index.ts"

export interface SqliteCacheOptions {
  /** File path. `":memory:"` for RAM-only. Default: `./.bunny/cache.sqlite`. */
  readonly path?: string
  /** Max entries; oldest evicted first. Default: 100_000. */
  readonly maxEntries?: number
}

export function sqliteCache(opts: SqliteCacheOptions = {}): CacheStore & {
  readonly sweep: () => void
  readonly close: () => void
  readonly [Symbol.dispose]: () => void
  readonly [Symbol.asyncDispose]: () => Promise<void>
} {
  const path = opts.path ?? "./.bunny/cache.sqlite"
  const maxEntries = opts.maxEntries ?? 100_000
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true })
  const db = new Database(path, { create: true })
  // Wait for another process to finish its write instead of failing the request.
  db.run("PRAGMA busy_timeout = 5000;")
  db.run("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;")
  db.run(`
    CREATE TABLE IF NOT EXISTS bunny_cache (
      k TEXT PRIMARY KEY,
      status INTEGER NOT NULL,
      headers TEXT NOT NULL,
      body BLOB NOT NULL,
      etag TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS bunny_cache_created_at ON bunny_cache (created_at);
  `)
  const columns = db.query("PRAGMA table_info(bunny_cache)").all() as { name: string }[]
  if (!columns.some((c) => c.name === "expires_at")) {
    db.run("ALTER TABLE bunny_cache ADD COLUMN expires_at INTEGER")
  }
  db.run("CREATE INDEX IF NOT EXISTS bunny_cache_expires_at ON bunny_cache (expires_at);")
  const stmtGet = db.prepare(
    "SELECT status, headers, body, etag, created_at AS createdAt, expires_at AS expiresAt FROM bunny_cache WHERE k = ?",
  )
  const stmtSet = db.prepare(
    "INSERT OR REPLACE INTO bunny_cache (k, status, headers, body, etag, created_at, expires_at) VALUES (?,?,?,?,?,?,?)",
  )
  const stmtExpire = db.prepare(
    "DELETE FROM bunny_cache WHERE expires_at IS NOT NULL AND expires_at < ?",
  )
  const stmtCount = db.prepare("SELECT COUNT(*) AS c FROM bunny_cache")
  const stmtPrune = db.prepare(
    "DELETE FROM bunny_cache WHERE rowid IN (SELECT rowid FROM bunny_cache ORDER BY created_at ASC, rowid ASC LIMIT ?)",
  )

  let approxCount = (stmtCount.get() as { c: number } | undefined)?.c ?? 0

  const sweep = () => {
    stmtExpire.run(Date.now())
    const row = stmtCount.get() as { c: number } | undefined
    const count = row ? row.c : 0
    if (count > maxEntries) {
      stmtPrune.run(count - maxEntries)
      approxCount = maxEntries
    } else {
      approxCount = count
    }
  }
  // Finalize first: with a statement still open, close() only takes effect at the next GC,
  // and until then the file stays open (and cannot be deleted or replaced on Windows).
  const close = () => {
    for (const statement of [stmtGet, stmtSet, stmtExpire, stmtCount, stmtPrune])
      statement.finalize()
    db.close()
  }

  return {
    get(key) {
      const row = stmtGet.get(key) as
        | {
            status: number
            headers: string
            body: Uint8Array
            etag: string
            createdAt: number
            expiresAt: number | null
          }
        | undefined
      if (!row) return undefined
      if (row.expiresAt !== null && row.expiresAt < Date.now()) return undefined
      return {
        status: row.status,
        headers: JSON.parse(row.headers) as Record<string, string>,
        body: new Uint8Array(row.body),
        etag: row.etag,
        createdAt: row.createdAt,
      } satisfies CacheEntry
    },
    set(key, value, ttlMs) {
      const expiresAt = ttlMs !== undefined ? Date.now() + ttlMs : null
      stmtSet.run(
        key,
        value.status,
        JSON.stringify(value.headers),
        value.body,
        value.etag,
        value.createdAt,
        expiresAt,
      )
      approxCount++
      if (approxCount > maxEntries) sweep()
    },
    sweep,
    close,
    [Symbol.dispose]: close,
    async [Symbol.asyncDispose]() {
      close()
    },
  }
}
