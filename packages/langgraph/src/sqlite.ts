/** LangGraph's own SQLite checkpointer, on Bun's built-in SQLite. */

import { Database } from "bun:sqlite"
import { mkdirSync } from "node:fs"
import { dirname } from "node:path"
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite"

type SaverDatabase = ConstructorParameters<typeof SqliteSaver>[0]

export interface BunSqliteSaverOptions {
  /** Default: `./.bunny/langgraph.sqlite`. */
  readonly path?: string
}

/**
 * A checkpointer that keeps threads in a SQLite file:
 *
 * ```ts
 * const graph = builder.compile({ checkpointer: bunSqliteSaver() })
 * ```
 *
 * `@langchain/langgraph-checkpoint-sqlite` opens its file with `better-sqlite3`, a native
 * addon that Bun doesn't load. This gives the same checkpointer, with its own tables and
 * queries, a `bun:sqlite` database instead. For more than one server, use LangGraph's
 * Postgres checkpointer.
 */
export function bunSqliteSaver(options: BunSqliteSaverOptions = {}): SqliteSaver & {
  readonly close: () => void
  readonly [Symbol.dispose]: () => void
} {
  const path = options.path ?? "./.bunny/langgraph.sqlite"
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true })
  const db = new Database(path, { create: true })
  // Wait for another process to finish its write instead of failing the run.
  db.run("PRAGMA busy_timeout = 5000;")
  const statements = new Set<{ finalize(): void }>()

  // The four methods the checkpointer calls, as `better-sqlite3` behaves.
  const adapter = {
    pragma: (pragma: string) => db.run(`PRAGMA ${pragma}`),
    exec: (sql: string) => db.run(sql),
    transaction: (fn: (...args: unknown[]) => unknown) => db.transaction(fn),
    prepare(sql: string) {
      const statement = db.prepare(sql)
      statements.add(statement)
      type Values = Parameters<typeof statement.all>
      return {
        all: (...values: Values) => statement.all(...values),
        run: (...values: Values) => statement.run(...values),
        // No row is `undefined` there and `null` here, and the checkpointer tests for the former.
        get: (...values: Values) => statement.get(...values) ?? undefined,
      }
    },
  }

  const saver = new SqliteSaver(adapter as unknown as SaverDatabase)
  // Finalize first: with a statement still open, the file stays open until the next GC,
  // and until then can't be deleted or replaced on Windows.
  const close = (): void => {
    for (const statement of statements) statement.finalize()
    statements.clear()
    db.close()
  }
  return Object.assign(saver, { close, [Symbol.dispose]: close })
}
