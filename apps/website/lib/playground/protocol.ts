/**
 * What the playground page, the sandboxed frame and the worker inside it say to each other.
 * Everything here is plain data: it crosses `postMessage` twice.
 */

export interface PlaygroundProject {
  /** Path from the project root to source text, such as `src/app.ts`. */
  readonly files: Readonly<Record<string, string>>
  /** The file whose default export is the app. */
  readonly entry: string
}

export interface PlaygroundRequest {
  readonly method: string
  /** Path and query, such as `/todos?done=true`. */
  readonly path: string
  readonly headers: Readonly<Record<string, string>>
  readonly body?: string
}

export interface PlaygroundLog {
  readonly level: "log" | "info" | "warn" | "error" | "debug"
  readonly text: string
}

export interface PlaygroundResponse {
  readonly status: number
  readonly statusText: string
  readonly headers: readonly (readonly [string, string])[]
  /** Decoded text; empty when `binary`. */
  readonly body: string
  readonly bodyBytes: number
  readonly truncated: boolean
  readonly binary: boolean
  readonly durationMs: number
}

export interface PlaygroundRoute {
  readonly method: string
  readonly path: string
}

export interface RunFailure {
  /**
   * `compile`: the source did not parse. `load`: it threw while being evaluated, or exports no
   * app. `request`: `app.fetch()` threw. `timeout`: the worker was stopped. `sandbox`: the
   * sandbox itself failed.
   */
  readonly phase: "compile" | "load" | "request" | "timeout" | "sandbox"
  readonly message: string
  readonly file?: string
  readonly line?: number
}

export type RunOutcome =
  | {
      readonly ok: true
      readonly response: PlaygroundResponse
      readonly logs: readonly PlaygroundLog[]
    }
  | { readonly ok: false; readonly error: RunFailure; readonly logs: readonly PlaygroundLog[] }

export interface RunResult {
  /** One outcome per request, in order. A project that fails to load has a single failure. */
  readonly outcomes: readonly RunOutcome[]
  /** The routes the app registered, when it loaded. */
  readonly routes: readonly PlaygroundRoute[]
}

export interface RunMessage {
  readonly type: "run"
  readonly id: number
  readonly project: PlaygroundProject
  readonly requests: readonly PlaygroundRequest[]
  /** Build the app again first, so state from earlier requests is gone. */
  readonly fresh: boolean
}

export type ToSandbox =
  /** The worker's source, fetched by the page: the frame has no network access of its own. */
  { readonly type: "init"; readonly runtime: string } | RunMessage | { readonly type: "reset" }

export type FromSandbox =
  { readonly type: "ready" } | ({ readonly type: "result"; readonly id: number } & RunResult)

/** The worker is stopped when a run takes longer than this, which is how an endless loop ends. */
export const RUN_TIMEOUT_MS = 5000

export const MAX_BODY_BYTES = 200_000
export const MAX_LOGS = 200
export const MAX_LOG_CHARS = 2000
