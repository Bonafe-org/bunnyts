/**
 * `bunny routes [entry]` — print the app's route graph.
 *
 * Flags:
 *   --method <M>    Filter by HTTP method (e.g. --method GET)
 *   --filter <q>    Filter by path, name, or tag substring
 *   --mcp           Only show routes exposed via MCP
 *   --json          The route graph as JSON (see ../route-graph.ts)
 */

import { relative } from "node:path"
import { type ParsedArgs, boolFlag, isJson, stringFlag } from "../args.ts"
import { resolveEntry } from "../entry.ts"
import { loadApp } from "../load-app.ts"
import { routeGraph } from "../route-graph.ts"
import { createUI, resolveMode } from "../ui/index.ts"

export async function runRoutes(args: ParsedArgs): Promise<number> {
  const mode = resolveMode(args.flags)
  const ui = createUI(mode)

  const entry = await resolveEntry(args.positional)
  if (!entry) {
    if (isJson(args.flags)) console.log(JSON.stringify({ error: "no entry file found" }))
    else {
      ui.error("No entry file found", {
        detail: "Tried src/app.ts, app.ts, src/index.ts, index.ts",
        hint: `Pass an explicit entry (${ui.err.cmd("bunny routes src/server.ts")}) or run ${ui.err.cmd("bunny init")}.`,
      })
    }
    return 2
  }
  const app = await loadApp(entry)
  if (!app) {
    if (isJson(args.flags)) {
      console.log(JSON.stringify({ error: `no default/named 'app' export in ${entry}` }))
    } else {
      ui.error(`No default or named 'app' export found in ${entry}`)
    }
    return 2
  }

  const methodFilter = stringFlag(args.flags, "method", "m")?.toUpperCase()
  const textFilter = stringFlag(args.flags, "filter")?.toLowerCase()
  const onlyMcp = boolFlag(args.flags, "mcp")

  const graph = routeGraph(app, relative(process.cwd(), entry))
  const list = graph.routes.filter((r) => {
    if (methodFilter && r.method.toUpperCase() !== methodFilter) return false
    if (onlyMcp && !r.mcp) return false
    if (textFilter) {
      return (
        r.path.toLowerCase().includes(textFilter) ||
        (r.name?.toLowerCase().includes(textFilter) ?? false) ||
        r.tags.some((t) => t.toLowerCase().includes(textFilter))
      )
    }
    return true
  })

  if (isJson(args.flags)) {
    console.log(JSON.stringify({ ...graph, routes: list }, null, 2))
    return 0
  }

  if (list.length === 0) {
    console.log(ui.out.dim("No routes matched."))
    return 0
  }

  if (mode.quiet) {
    for (const r of list) console.log(`${r.method} ${r.path}`)
    return 0
  }

  const s = ui.out
  const rows = list.map((r) => {
    const badges: string[] = []
    if (r.mcp) badges.push(s.magenta("[mcp]"))
    if (r.auth) badges.push(s.yellow("[auth]"))
    const meta = [r.name ? s.bold(r.name) : "", r.summary ? s.dim(r.summary) : "", ...badges]
      .filter(Boolean)
      .join("  ")
    return [s.method(r.method), s.path(r.path), meta]
  })

  ui.table(["method", "path", "name / meta"], rows)
  console.log(
    `\n${s.bold(String(list.length))} route(s)${list.length !== app.routeList.length ? s.dim(` (of ${app.routeList.length} total)`) : ""}`,
  )
  return 0
}
