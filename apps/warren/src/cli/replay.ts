/**
 * Queues stored events for publication again, after the stream was lost or the database
 * was restored next to an empty broker. Usage: bun run replay <projectId> | --all
 *
 * Run it before starting the control plane: the relay then publishes each event once.
 * Run afterwards, events published in the meantime go out a second time (consumers skip
 * them; the stream keeps both copies once the broker's duplicate window has passed).
 */
import { loadConfig } from "../config.ts"
import { openDatabase } from "../db/connect.ts"
import { replay } from "../events/relay.ts"
import { Uuid } from "../http/shared.ts"

const target = process.argv[2]
const projectId = Uuid.safeParse(target)
if (target !== "--all" && !projectId.success) {
  console.error("usage: bun run replay <projectId> | --all")
  process.exit(2)
}

const sql = openDatabase(loadConfig())
try {
  const projects = projectId.success
    ? ((await sql`SELECT id FROM project WHERE id = ${projectId.data}`) as { id: string }[])
    : ((await sql`SELECT id FROM project ORDER BY id`) as { id: string }[])
  if (projectId.success && projects.length === 0) {
    console.error("no such project")
    process.exitCode = 1
  } else {
    let queued = 0
    for (const p of projects) queued += await replay(sql, { projectId: p.id })
    console.log(JSON.stringify({ msg: "replay", projects: projects.length, queued }))
  }
} finally {
  await sql.close()
}
