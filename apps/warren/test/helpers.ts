import type { SQL } from "bun"
import { migrate } from "../src/db/migrate.ts"

/** Migrates and empties the test database. Refuses anything not named `*_test`. */
export async function resetDatabase(sql: SQL): Promise<void> {
  const rows = (await sql`SELECT current_database() AS name`) as { name: string }[]
  if (!rows[0]!.name.endsWith("_test")) throw new Error("refusing to truncate a non-test database")
  await migrate(sql)
  await sql`TRUNCATE knowledge, experiment, admission, provider_limit, budget, usage_record, reservation, model_price, price_catalog, model, provider, dead_event, lease, task, worker, processed_event, outbox, event_log, membership,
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
