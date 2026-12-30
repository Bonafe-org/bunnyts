/**
 * warren-watch: a terminal view of one project as things happen.
 *
 *   WARREN_TOKEN=... bun src/main.tsx --url https://warren.example --project <id>
 *
 * The token comes from the environment only: command-line arguments are visible to other
 * users of the machine.
 */
// First, on purpose: it decides about colour before the drawing library loads.
import "./colour.ts"
import { Redacted } from "bunny-warren/worker"
import { render } from "ink"
import { ApiError, WarrenClient, type WorkerView } from "./client.ts"
import { follow, type Status } from "./feed.ts"
import { apply, EMPTY, type ViewState } from "./state.ts"
import { App, type Snapshot, type Store } from "./ui.tsx"

const USAGE = `Usage: WARREN_TOKEN=<token> warren-watch --project <id> [options]

  --project <id>     project to watch (or WARREN_PROJECT)
  --url <url>        Warren API (or WARREN_URL; default http://127.0.0.1:2999)
  --interval <ms>    how often to ask for new events (default 1000, minimum 250)
  --plain            one line per event instead of the full-screen view
                     (chosen automatically when the output is not a terminal)
  --json             one complete event per line, exactly as Warren stored it
  --no-emoji         plain symbols instead of emoji (the default in terminals
                     known to draw emoji badly)
  --no-motion        nothing moves: no spinners, moving bars or running clocks
  --inline           draw below the prompt instead of taking the whole window

Colours follow NO_COLOR and FORCE_COLOR.

The token is read from WARREN_TOKEN and never from the command line.`

export interface Args {
  readonly url: string
  readonly projectId: string
  readonly intervalMs: number
  readonly plain: boolean
  readonly json: boolean
  readonly emoji: boolean
  readonly motion: boolean
  /** Draw in the normal screen, leaving the last frame behind on exit. */
  readonly inline: boolean
}

export function parseArgs(argv: readonly string[], env: Record<string, string | undefined>): Args {
  let url = env["WARREN_URL"] ?? "http://127.0.0.1:2999"
  let projectId = env["WARREN_PROJECT"]
  let intervalMs = 1000
  let plain = false
  let json = false
  let motion = true
  let inline = false
  // The old Windows console draws emoji as boxes; Windows Terminal and the rest do not.
  let emoji =
    process.platform !== "win32" ||
    env["WT_SESSION"] !== undefined ||
    env["TERM_PROGRAM"] !== undefined
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!
    const value = (): string => {
      const v = argv[++i]
      if (v === undefined) throw new Error(`${arg} needs a value`)
      return v
    }
    if (arg === "--url") url = value()
    else if (arg === "--project") projectId = value()
    else if (arg === "--interval") intervalMs = Number(value())
    else if (arg === "--plain") plain = true
    else if (arg === "--json") json = true
    else if (arg === "--no-emoji") emoji = false
    else if (arg === "--emoji") emoji = true
    else if (arg === "--no-motion") motion = false
    else if (arg === "--inline") inline = true
    else if (arg === "--token" || arg.startsWith("--token=")) {
      throw new Error("pass the token in WARREN_TOKEN, not on the command line")
    } else throw new Error(`unknown option ${arg}`)
  }
  if (projectId === undefined || !/^[0-9a-f-]{36}$/i.test(projectId)) {
    throw new Error("--project must be a project id")
  }
  if (!Number.isInteger(intervalMs) || intervalMs < 250 || intervalMs > 60_000) {
    throw new Error("--interval must be between 250 and 60000")
  }
  return { url, projectId, intervalMs, plain, json, emoji, motion, inline }
}

function createStore(): Store & {
  events(view: ViewState): void
  workers(w: WorkerView[]): void
  status(s: Status): void
} {
  let snap: Snapshot = { view: EMPTY, workers: [], status: { kind: "catching_up", events: 0 } }
  const listeners = new Set<() => void>()
  let scheduled = false
  // Many events can arrive in one tick; draw once for all of them.
  const changed = (): void => {
    if (scheduled) return
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      for (const l of listeners) l()
    })
  }
  return {
    get: () => snap,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    events(view) {
      snap = { ...snap, view }
      changed()
    },
    workers(workers) {
      snap = { ...snap, workers }
      changed()
    },
    status(status) {
      snap = { ...snap, status }
      changed()
    },
  }
}

export async function main(
  argv: readonly string[],
  env: Record<string, string | undefined>,
): Promise<number> {
  let args: Args
  try {
    if (argv.includes("--help") || argv.includes("-h")) {
      console.log(USAGE)
      return 0
    }
    args = parseArgs(argv, env)
  } catch (err) {
    console.error(`${(err as Error).message}\n\n${USAGE}`)
    return 2
  }
  const token = env["WARREN_TOKEN"]
  if (token === undefined || token === "") {
    console.error(`WARREN_TOKEN is not set\n\n${USAGE}`)
    return 2
  }

  let client: WarrenClient
  let title: string
  try {
    client = new WarrenClient({ baseUrl: args.url, token: Redacted.make(token) })
    const project = await client.project(args.projectId)
    title = `${project.name} (${project.slug})`
  } catch (err) {
    const why =
      err instanceof ApiError
        ? err.status === 401
          ? "the token was refused"
          : err.status === 403 || err.status === 404
            ? "no such project, or this token has no access to it"
            : `Warren answered ${err.status}`
        : err instanceof Error && err.message.includes("TLS")
          ? err.message
          : `cannot reach Warren at ${args.url}`
    console.error(why)
    return 1
  }

  const abort = new AbortController()
  let view = EMPTY
  let stopped: string | null = null

  if (args.plain || args.json || !process.stdout.isTTY) {
    process.on("SIGINT", () => abort.abort())
    process.on("SIGTERM", () => abort.abort())
    await follow({
      client,
      projectId: args.projectId,
      intervalMs: args.intervalMs,
      signal: abort.signal,
      onWorkers: () => {},
      onEvents: (events) => {
        const before = view.feed.at(-1)?.seq ?? "0"
        view = apply(view, events)
        for (const l of view.feed) {
          if (BigInt(l.seq) <= BigInt(before)) continue
          console.log(
            args.json
              ? JSON.stringify({ seq: l.seq, ...l.envelope })
              : `${l.time} #${l.seq} ${l.actor} ${l.text} [${l.type}]`,
          )
        }
      },
      onStatus: (s) => {
        if (s.kind === "stopped") stopped = s.reason
        if (s.kind === "retrying") console.error(`${s.reason}; trying again in ${s.inSeconds} s`)
      },
    })
    if (stopped !== null) console.error(stopped)
    return stopped === null ? 0 : 1
  }

  const store = createStore()
  const actions = {
    task: (id: string) => client.task(args.projectId, id),
    decide: (id: string, verdict: "approve" | "reject") =>
      client.decide(args.projectId, id, verdict),
  }
  const ink = render(
    <App store={store} title={title} actions={actions} emoji={args.emoji} motion={args.motion} />,
    {
      exitOnCtrlC: false,
      // Its own screen, like an editor: the window is redrawn whole on every resize and
      // what was in the terminal comes back on exit.
      alternateScreen: !args.inline,
      // Only the cells that changed are written, so a spinner does not repaint the window.
      incrementalRendering: true,
    },
  )
  void follow({
    client,
    projectId: args.projectId,
    intervalMs: args.intervalMs,
    signal: abort.signal,
    onWorkers: (w) => store.workers(w),
    onEvents: (events) => {
      view = apply(view, events)
      store.events(view)
    },
    onStatus: (s) => store.status(s),
  })
  await ink.waitUntilExit()
  abort.abort()
  // The screen is gone with the alternate buffer; say what was seen.
  if (!args.inline) {
    const t = view.totals
    console.log(
      `${title}: ${t.events} events seen, last #${view.lastSeq}, ${view.tasks.size} tasks`,
    )
  }
  return 0
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2), process.env)
