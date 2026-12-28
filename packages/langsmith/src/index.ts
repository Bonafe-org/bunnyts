/**
 * @bunnyts/langsmith — sends LangChain runs to LangSmith.
 *
 * Nothing is traced unless this is added and its `runConfig()` is given to a run. What is
 * sent has secrets masked first, and what is still queued goes out on shutdown.
 */

import type { AppContext, BunnyPlugin } from "@bunnyts/core"
import { DEFAULT_REDACT, redact } from "@bunnyts/log"
import { LangChainTracer } from "@langchain/core/tracers/tracer_langchain"
import { Client } from "langsmith"

export interface LangSmithConfig {
  /** A LangSmith API key. Server-side only: never ship it in a web or mobile bundle. */
  readonly apiKey: string
  /** The LangSmith project runs are filed under. Default: `"default"`. */
  readonly project?: string
  /** For a region other than the default, or a self-hosted LangSmith. */
  readonly endpoint?: string
  /**
   * What to send of a run's inputs and outputs, which include prompts and model answers.
   * `"masked"` (default) sends them with the values of secret-looking fields replaced.
   * `"none"` sends only names, timings, token counts, and errors.
   */
  readonly content?: "masked" | "none"
  /** Field names to mask, added to the ones `@bunnyts/log` masks (`password`, `token`, ...). */
  readonly redact?: readonly string[]
  /** Exact values to mask wherever they appear in a string, such as the values of `env.secrets`. */
  readonly secrets?: readonly string[]
  /** The share of runs to trace, from `0` to `1`. Default: all. */
  readonly sampleRate?: number
  /** Added to every run's metadata. Default: the request's method and path, without its query. */
  readonly metadata?: (args: {
    readonly req: Request
    readonly ctx: AppContext
  }) => Record<string, unknown>
}

export interface LangSmithTracing extends BunnyPlugin {
  /**
   * The `callbacks` and `metadata` that trace a run. Spread it into a `RunnableConfig`:
   *
   * ```ts
   * agentRoutes("/chat", agent, { body, config: (args) => tracing.runConfig(args) })
   * ```
   */
  runConfig(args: { readonly req: Request; readonly ctx: AppContext }): {
    readonly callbacks: readonly unknown[]
    readonly metadata: Record<string, unknown>
  }
  /** Sends what is queued. `dispose()` does this on shutdown. */
  flush(): Promise<void>
}

const MASK = "[redacted]"

/** Replaces each secret value inside any string of `value`. */
function maskValues(value: unknown, secrets: readonly string[], depth = 0): unknown {
  if (typeof value === "string") {
    let masked = value
    for (const secret of secrets) masked = masked.replaceAll(secret, MASK)
    return masked
  }
  if (typeof value !== "object" || value === null || depth > 32) return value
  if (Array.isArray(value)) return value.map((item) => maskValues(item, secrets, depth + 1))
  const out: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value)) out[key] = maskValues(item, secrets, depth + 1)
  return out
}

/**
 * Trace LangChain runs in LangSmith:
 *
 * ```ts
 * const tracing = langsmith({ apiKey: env.LANGSMITH_API_KEY, project: "support-bot" })
 * new Bunny().use(tracing).router({
 *   chat: agentRoutes("/chat", agent, { body, config: (args) => tracing.runConfig(args) }),
 * })
 * ```
 *
 * It reads no environment variable and no request header, so tracing is on exactly where
 * `runConfig()` is used, and a client can't attach a run to a trace of its choosing.
 */
export function langsmith(config: LangSmithConfig): LangSmithTracing {
  if (config.apiKey.trim() === "") {
    throw new TypeError(
      "langsmith: `apiKey` is empty. Fix: pass your LangSmith API key, or leave the plugin out.",
    )
  }
  const { project = "default", content = "masked" } = config
  const fields =
    config.redact === undefined ? DEFAULT_REDACT : [...DEFAULT_REDACT, ...config.redact]
  // An empty secret would match everywhere.
  const secrets = (config.secrets ?? []).filter((secret) => secret !== "")
  const mask = (values: Record<string, unknown>): Record<string, unknown> =>
    maskValues(redact(values, fields), secrets) as Record<string, unknown>

  const client = new Client({
    apiKey: config.apiKey,
    ...(config.endpoint !== undefined && { apiUrl: config.endpoint }),
    ...(config.sampleRate !== undefined && { tracingSamplingRate: config.sampleRate }),
    ...(content === "none" ? { hideInputs: true, hideOutputs: true } : { anonymizer: mask }),
  })

  return {
    name: "@bunnyts/langsmith",
    runConfig(args) {
      const url = new URL(args.req.url)
      return {
        callbacks: [new LangChainTracer({ client, projectName: project })],
        metadata: mask(
          config.metadata ? config.metadata(args) : { method: args.req.method, path: url.pathname },
        ),
      }
    },
    flush: () => client.awaitPendingTraceBatches(),
    async dispose() {
      await client.awaitPendingTraceBatches()
    },
  }
}
