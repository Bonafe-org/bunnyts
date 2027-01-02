import type { SQL } from "bun"
import { migrate } from "../src/db/migrate.ts"

/** Migrates and empties the test database. Refuses anything not named `*_test`. */
export async function resetDatabase(sql: SQL): Promise<void> {
  const rows = (await sql`SELECT current_database() AS name`) as { name: string }[]
  if (!rows[0]!.name.endsWith("_test")) throw new Error("refusing to truncate a non-test database")
  await migrate(sql)
  await sql`TRUNCATE project_upstream, repo_edge, repo_symbol, repo_file, repo_snapshot, repository, identity_audit, knowledge, experiment, admission, provider_limit, budget, usage_record, reservation, model_price, price_catalog, model, provider, dead_event, lease, task, worker, processed_event, outbox, event_log, membership,
            project, actor_token`
  // The system actor comes from a migration and must survive.
  await sql`DELETE FROM actor WHERE name <> 'warren-system'`
}

export async function until(check: () => boolean | Promise<boolean>, ms = 10_000): Promise<void> {
  const deadline = Date.now() + ms
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error("condition not met in time")
    await Bun.sleep(20)
  }
}

/**
 * Made-up credentials in the formats secrets.ts recognises. Assembled from pieces so that
 * no scanner mistakes this file for a leak; none of them is real.
 */
const fill = (n: number, c = "a1B2") => c.repeat(Math.ceil(n / c.length)).slice(0, n)
export const SAMPLE_SECRETS = {
  warren: `wrn${"_"}${fill(43)}`,
  anthropic: `sk-ant${"-"}api03-${fill(40)}`,
  openai: `sk-pro${"j-"}${fill(48)}`,
  github: `gh${"p_"}${fill(36)}`,
  githubFine: `github${"_pat_"}${fill(60)}`,
  aws: `AKI${"A"}${fill(16, "Q7ZK")}`,
  google: `AIz${"a"}${fill(35)}`,
  slack: `xox${"b-"}${fill(24, "1234")}-${fill(12)}`,
  privateKey: `-----BEGIN ${"RSA PRIVATE"} KEY-----`,
  urlPassword: `postgres://app:${fill(12)}@db.internal:5432/app`,
} as const
