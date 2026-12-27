/**
 * bun:sqlite-backed RateLimitStore — survives process restart; well-
 * suited for single-node deployments. For multi-node, use `@bunnyts/rate-limit/redis`.
 */

import { Database } from "bun:sqlite"
import { mkdirSync } from "node:fs"
import { dirname } from "node:path"
import type { RateLimitResult, RateLimitStore } from "./index.ts"

export interface SqliteRateLimitOptions {
  readonly path?: string
  /** Maximum tracked keys before oldest-expiring entries are pruned. Default: 100_000. */
  readonly maxEntries?: number
}

export function sqliteRateLimit(opts: SqliteRateLimitOptions = {}): RateLimitStore & {
  readonly sweep: () => void
  readonly close: () => void
  readonly [Symbol.dispose]: () => void
  readonly [Symbol.asyncDispose]: () => Promise<void>
} {
  const path = opts.path ?? "./.bunny/rate-limit.sqlite"
  const maxEntries = opts.maxEntries ?? 100_000
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true })
  const db = new Database(path, { create: true })
  // Wait for another process to finish its write instead of failing the request.
  db.run("PRAGMA busy_timeout = 5000;")
  db.run("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;")
  db.run(`
    CREATE TABLE IF NOT EXISTS bunny_rl (
      k TEXT PRIMARY KEY,
      count INTEGER NOT NULL,
      reset_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS bunny_rl_reset_at ON bunny_rl (reset_at);
  `)
  // Single atomic upsert so concurrent connections cannot double-count or miss window resets.
  const stmtTake = db.prepare(`
    INSERT INTO bunny_rl (k, count, reset_at) VALUES (?, 1, ?)
    ON CONFLICT(k) DO UPDATE SET
      count = CASE WHEN bunny_rl.reset_at <= ? THEN 1 ELSE bunny_rl.count + 1 END,
      reset_at = CASE WHEN bunny_rl.reset_at <= ? THEN excluded.reset_at ELSE bunny_rl.reset_at END
    RETURNING count, reset_at AS resetAt
  `)
  const stmtSweep = db.prepare("DELETE FROM bunny_rl WHERE reset_at <= ?")
  const stmtCount = db.prepare("SELECT COUNT(*) AS c FROM bunny_rl")
  const stmtPrune = db.prepare(
    "DELETE FROM bunny_rl WHERE rowid IN (SELECT rowid FROM bunny_rl ORDER BY reset_at ASC, rowid ASC LIMIT ?)",
  )

  let approxCount = (stmtCount.get() as { c: number } | undefined)?.c ?? 0
  let writes = 0

  const sweep = () => {
    stmtSweep.run(Date.now())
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
    for (const statement of [stmtTake, stmtSweep, stmtCount, stmtPrune]) statement.finalize()
    db.close()
  }

  return {
    take(key, limit, windowMs): RateLimitResult {
      const now = Date.now()
      const row = stmtTake.get(key, now + windowMs, now, now) as {
        count: number
        resetAt: number
      }
      if (row.count === 1) approxCount++
      if (approxCount > maxEntries || ++writes % 1000 === 0) sweep()
      const allowed = row.count <= limit
      return {
        allowed,
        remaining: Math.max(0, limit - row.count),
        resetMs: Math.max(0, row.resetAt - now),
      }
    },
    sweep,
    close,
    [Symbol.dispose]: close,
    async [Symbol.asyncDispose]() {
      close()
    },
  }
}
