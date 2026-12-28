/** Notes in SQLite. */

import { Database, constants } from "bun:sqlite"
import type { Note } from "./contracts.ts"

export interface Store {
  list(): readonly Note[]
  add(title: string): Note
  close(): void
}

/** Pass `:memory:` for a store that ends with the process. */
export function openStore(path: string): Store {
  const db = new Database(path, { create: true, strict: true })
  db.run("PRAGMA journal_mode = WAL")
  // macOS's SQLite keeps the `-wal` file after closing unless told otherwise.
  db.fileControl(constants.SQLITE_FCNTL_PERSIST_WAL, 0)
  db.run(
    "CREATE TABLE IF NOT EXISTS notes (id TEXT PRIMARY KEY, title TEXT NOT NULL, createdAt TEXT NOT NULL)",
  )
  const all = db.query<Note, []>("SELECT id, title, createdAt FROM notes ORDER BY rowid DESC")
  const insert = db.query<null, [string, string, string]>("INSERT INTO notes VALUES (?, ?, ?)")
  return {
    list: () => all.all(),
    add(title) {
      const note = { id: crypto.randomUUID(), title, createdAt: new Date().toISOString() }
      insert.run(note.id, note.title, note.createdAt)
      return note
    },
    close: () => db.close(),
  }
}
