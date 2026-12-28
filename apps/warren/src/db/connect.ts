import { SQL } from "bun"
import type { Config } from "../config.ts"
import { reveal } from "../redacted.ts"

/**
 * Opens the database. With a CA file the server's certificate and name are verified
 * (`verify-full`); otherwise the `sslmode` in the URL applies.
 */
export function openDatabase(config: Pick<Config, "databaseUrl" | "databaseCaFile">): SQL {
  const url = reveal(config.databaseUrl)
  return config.databaseCaFile === undefined
    ? new SQL(url)
    : new SQL(url, { tls: Bun.file(config.databaseCaFile) })
}
