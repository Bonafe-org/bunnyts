/** A `BudgetStore` in a SQLite file: survives a restart, for one server. */

import { Database } from "bun:sqlite"
import { mkdirSync } from "node:fs"
import { dirname } from "node:path"
import type { BudgetState, BudgetStore } from "./budget.ts"

export interface SqliteBudgetOptions {
  /** Default: `./.bunny/budget.sqlite`. */
  readonly path?: string
}

export function sqliteBudget(options: SqliteBudgetOptions = {}): BudgetStore & {
  readonly close: () => void
  readonly [Symbol.dispose]: () => void
  readonly [Symbol.asyncDispose]: () => Promise<void>
} {
  const path = options.path ?? "./.bunny/budget.sqlite"
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true })
  const db = new Database(path, { create: true })
  // Wait for another process to finish its write instead of failing the request.
  db.run("PRAGMA busy_timeout = 5000;")
  db.run("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;")
  db.run(`
    CREATE TABLE IF NOT EXISTS bunny_budget (
      k TEXT PRIMARY KEY,
      used REAL NOT NULL,
      reset_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS bunny_budget_reset_at ON bunny_budget (reset_at);
  `)
  // One statement, so two processes can't both read the old total and write over each other.
  const add = db.prepare(`
    INSERT INTO bunny_budget (k, used, reset_at) VALUES (?1, max(0, ?2), ?3)
    ON CONFLICT(k) DO UPDATE SET
      used = CASE WHEN bunny_budget.reset_at <= ?4 THEN max(0, ?2) ELSE max(0, bunny_budget.used + ?2) END,
      reset_at = CASE WHEN bunny_budget.reset_at <= ?4 THEN ?3 ELSE bunny_budget.reset_at END
    RETURNING used, reset_at AS resetAt
  `)
  const sweep = db.prepare("DELETE FROM bunny_budget WHERE reset_at <= ?")
  let writes = 0

  // Finalize first: with a statement still open, close() only takes effect at the next GC,
  // and until then the file stays open (and cannot be deleted or replaced on Windows).
  const close = (): void => {
    add.finalize()
    sweep.finalize()
    db.close()
  }

  return {
    add(key, amount, windowMs): BudgetState {
      const now = Date.now()
      if (++writes % 1000 === 0) sweep.run(now)
      return add.get(key, amount, now + windowMs, now) as BudgetState
    },
    close,
    [Symbol.dispose]: close,
    [Symbol.asyncDispose]: async () => close(),
  }
}
