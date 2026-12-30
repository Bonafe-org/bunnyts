/**
 * Turns a playground project into a running app and sends requests to it. Used by the worker in
 * the browser and, with the real packages, by the tests.
 */
import { transform } from "sucrase"
import {
  MAX_BODY_BYTES,
  MAX_LOG_CHARS,
  MAX_LOGS,
  type PlaygroundLog,
  type PlaygroundProject,
  type PlaygroundRequest,
  type PlaygroundRoute,
  type RunFailure,
  type RunOutcome,
  type RunResult,
} from "../lib/playground/protocol"

/** Import specifier to module namespace: what a project may import besides its own files. */
export type ModuleRegistry = Readonly<Record<string, unknown>>

interface FetchApp {
  fetch(request: Request): Response | Promise<Response>
  readonly routeList?: readonly { readonly method: string; readonly path: string }[]
}

export interface LoadedProject {
  readonly app: FetchApp
  readonly routes: readonly PlaygroundRoute[]
}

/** A failure with the phase, file and line the playground shows. */
export class ProjectError extends Error {
  readonly failure: RunFailure

  constructor(failure: RunFailure) {
    super(failure.message)
    this.failure = failure
  }
}

type LogLevel = PlaygroundLog["level"]
const LOG_LEVELS: readonly LogLevel[] = ["log", "info", "warn", "error", "debug"]

function formatLogValue(value: unknown): string {
  if (typeof value === "string") return value
  if (value instanceof Error) return value.stack ?? `${value.name}: ${value.message}`
  if (typeof value === "function") return `[Function ${value.name || "anonymous"}]`
  try {
    return (
      JSON.stringify(
        value,
        (_key, inner) => (typeof inner === "bigint" ? `${inner}n` : inner),
        2,
      ) ?? String(value)
    )
  } catch {
    return String(value)
  }
}

export interface LogSink {
  readonly console: Record<LogLevel, (...values: unknown[]) => void>
  drain(): PlaygroundLog[]
}

/** A `console` that keeps what is printed, bounded in count and length. */
export function createLogSink(): LogSink {
  let logs: PlaygroundLog[] = []
  const write =
    (level: LogLevel) =>
    (...values: unknown[]) => {
      if (logs.length === MAX_LOGS) {
        logs.push({ level: "warn", text: `Output stopped after ${MAX_LOGS} lines.` })
      }
      if (logs.length > MAX_LOGS) return
      const text = values.map(formatLogValue).join(" ")
      logs.push({
        level,
        text: text.length > MAX_LOG_CHARS ? `${text.slice(0, MAX_LOG_CHARS)}…` : text,
      })
    }
  const sink = Object.fromEntries(LOG_LEVELS.map((level) => [level, write(level)])) as Record<
    LogLevel,
    (...values: unknown[]) => void
  >
  return {
    console: sink,
    drain() {
      const drained = logs
      logs = []
      return drained
    },
  }
}

function resolveFile(
  project: PlaygroundProject,
  from: string,
  specifier: string,
): string | undefined {
  const segments = from.split("/").slice(0, -1)
  for (const part of specifier.split("/")) {
    if (part === "..") segments.pop()
    else if (part !== "." && part !== "") segments.push(part)
  }
  const base = segments.join("/")
  const candidates = [base, `${base}.ts`, base.replace(/\.js$/, ".ts"), `${base}/index.ts`]
  return candidates.find((candidate) => Object.hasOwn(project.files, candidate))
}

function compile(path: string, source: string): string {
  try {
    return transform(source, { transforms: ["typescript", "imports"], filePath: path }).code
  } catch (error) {
    const location = (error as { loc?: { line?: number } }).loc
    const message = error instanceof Error ? error.message : String(error)
    throw new ProjectError({
      phase: "compile",
      // Sucrase prefixes the message with the path and position, which are reported apart.
      message: message.replace(/^Error transforming [^:]+: /, "").replace(/ \(\d+:\d+\)$/, ""),
      file: path,
      ...(location?.line ? { line: location.line } : {}),
    })
  }
}

/** The line of `path` that an error thrown by evaluated code points at, when the engine says. */
function lineInStack(error: unknown, path: string): number | undefined {
  const stack = error instanceof Error ? (error.stack ?? "") : ""
  const match = new RegExp(
    `playground:///${path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:(\\d+)`,
  ).exec(stack)
  // The module wrapper adds two lines above the source.
  return match ? Math.max(1, Number(match[1]) - 2) : undefined
}

export function loadProject(
  project: PlaygroundProject,
  modules: ModuleRegistry,
  userConsole: object,
): LoadedProject {
  if (!Object.hasOwn(project.files, project.entry)) {
    throw new ProjectError({ phase: "load", message: `The project has no ${project.entry}.` })
  }
  const cache = new Map<string, { exports: Record<string, unknown> }>()

  const evaluate = (path: string): Record<string, unknown> => {
    const cached = cache.get(path)
    if (cached) return cached.exports
    const module = { exports: {} as Record<string, unknown> }
    cache.set(path, module)

    const require = (specifier: string): unknown => {
      if (specifier.startsWith(".")) {
        const target = resolveFile(project, path, specifier)
        if (!target) {
          throw new ProjectError({
            phase: "load",
            message: `${path} imports "${specifier}", which is not a file in this project.`,
            file: path,
          })
        }
        return evaluate(target)
      }
      if (Object.hasOwn(modules, specifier)) return modules[specifier]
      throw new ProjectError({
        phase: "load",
        message:
          `"${specifier}" is not available in the playground. ` +
          `It can import: ${Object.keys(modules).join(", ")}.`,
        file: path,
      })
    }

    const code = compile(path, project.files[path]!)
    try {
      // `new Function` is the point of the sandbox: this only ever runs inside the worker of a
      // frame with an opaque origin and no network, or in tests on our own templates.
      const run = new Function(
        "require",
        "module",
        "exports",
        "console",
        `${code}\n//# sourceURL=playground:///${path}`,
      )
      run(require, module, module.exports, userConsole)
    } catch (error) {
      if (error instanceof ProjectError) throw error
      const line = lineInStack(error, path)
      throw new ProjectError({
        phase: "load",
        message: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
        file: path,
        ...(line ? { line } : {}),
      })
    }
    return module.exports
  }

  const exported = evaluate(project.entry)
  const app = (exported.default ?? exported.app ?? exported.api) as FetchApp | undefined
  if (typeof app?.fetch !== "function") {
    throw new ProjectError({
      phase: "load",
      message:
        `${project.entry} does not export an app. ` +
        "End it with `export default new Bunny()…` so the playground can call `app.fetch()`.",
      file: project.entry,
    })
  }

  let routes: PlaygroundRoute[] = []
  try {
    routes = (app.routeList ?? []).map((route) => ({ method: route.method, path: route.path }))
  } catch (error) {
    // Building the route table is where duplicate routes and bad options are reported.
    throw new ProjectError({
      phase: "load",
      message: error instanceof Error ? error.message : String(error),
      file: project.entry,
    })
  }
  return { app, routes }
}

const TEXT_TYPES =
  /^(text\/|application\/(json|[\w.+-]*\+json|xml|[\w.+-]*\+xml|javascript|x-www-form-urlencoded))/i

/** The origin requests appear to come to. It resolves nowhere: the sandbox has no network. */
export const PLAYGROUND_ORIGIN = "http://playground.local"

export async function sendRequest(app: FetchApp, request: PlaygroundRequest) {
  const method = request.method.toUpperCase()
  const hasBody =
    request.body !== undefined && request.body !== "" && method !== "GET" && method !== "HEAD"
  const path = request.path.startsWith("/") ? request.path : `/${request.path}`
  const started = performance.now()
  const response = await app.fetch(
    new Request(`${PLAYGROUND_ORIGIN}${path}`, {
      method,
      headers: request.headers,
      ...(hasBody ? { body: request.body } : {}),
    }),
  )
  const bytes = new Uint8Array(await response.arrayBuffer())
  const durationMs = Math.round((performance.now() - started) * 100) / 100

  const type = response.headers.get("content-type") ?? ""
  const binary = bytes.byteLength > 0 && type !== "" && !TEXT_TYPES.test(type)
  const truncated = bytes.byteLength > MAX_BODY_BYTES
  const headers: [string, string][] = []
  response.headers.forEach((value, name) => {
    // `forEach` joins repeated headers; cookies are listed one by one below.
    if (name !== "set-cookie") headers.push([name, value])
  })
  for (const cookie of response.headers.getSetCookie()) headers.push(["set-cookie", cookie])

  return {
    status: response.status,
    statusText: response.statusText,
    headers,
    body: binary
      ? ""
      : new TextDecoder().decode(truncated ? bytes.subarray(0, MAX_BODY_BYTES) : bytes),
    bodyBytes: bytes.byteLength,
    truncated,
    binary,
    durationMs,
  }
}

function failureOf(error: unknown, phase: RunFailure["phase"]): RunFailure {
  if (error instanceof ProjectError) return error.failure
  return {
    phase,
    message: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
  }
}

/**
 * Keeps the app of the last project it was given, so in-memory state survives from one request
 * to the next until the source changes or a fresh run is asked for.
 */
export function createRunner(modules: ModuleRegistry, sink: LogSink = createLogSink()) {
  let loadedFrom = ""
  let loaded: LoadedProject | undefined

  return async function run(
    project: PlaygroundProject,
    requests: readonly PlaygroundRequest[],
    fresh: boolean,
  ): Promise<RunResult> {
    const key = JSON.stringify(project)
    if (fresh || key !== loadedFrom || !loaded) {
      loaded = undefined
      loadedFrom = key
      try {
        loaded = loadProject(project, modules, sink.console)
      } catch (error) {
        return {
          outcomes: [{ ok: false, error: failureOf(error, "load"), logs: sink.drain() }],
          routes: [],
        }
      }
    }

    const outcomes: RunOutcome[] = []
    for (const request of requests) {
      try {
        const response = await sendRequest(loaded.app, request)
        outcomes.push({ ok: true, response, logs: sink.drain() })
      } catch (error) {
        outcomes.push({ ok: false, error: failureOf(error, "request"), logs: sink.drain() })
      }
    }
    return { outcomes, routes: loaded.routes }
  }
}
