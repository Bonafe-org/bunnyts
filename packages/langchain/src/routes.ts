/** Routes that run a LangChain runnable: one answers with the result, one streams the run. */

import {
  type AppContext,
  BunnyError,
  type Infer,
  type InferIn,
  type RouteMeta,
  type SseEvent,
  type StandardSchemaV1,
  type TypedRoute,
  route,
  sse,
} from "@bunnyts/core"
import type { TokenBudget } from "./budget.ts"
import { runWithRequest } from "./tools.ts"
import { type TracerLike, type UsageTotals, trackUsage } from "./usage.ts"
import { toWire } from "./wire.ts"

/** Anything with LangChain's `invoke` and `stream`: an agent, a compiled graph, a chain, a model. */
export interface RunnableLike {
  invoke(input: unknown, config?: Record<string, unknown>): Promise<unknown>
  stream(input: unknown, config?: Record<string, unknown>): Promise<AsyncIterable<unknown>>
}

export type StreamMode = "values" | "updates" | "messages" | "custom" | "tools" | "debug"

export interface RunArgs<Body> {
  readonly req: Request
  readonly ctx: AppContext
  readonly body: Body
  /** The path's parameters, when `path` has any. */
  readonly params: Readonly<Record<string, string>>
}

/** A `RunnableConfig`. `signal` and `streamMode` are set by the route. */
export type RunConfig = Readonly<Record<string, unknown>> & {
  readonly callbacks?: readonly unknown[]
}

export interface RunSummary {
  readonly usage: UsageTotals
  readonly durationMs: number
  /** `"done"`, or why the run stopped early. */
  readonly outcome: "done" | "cancelled" | "timeout" | "error"
}

export interface AgentRoutesOptions<S extends StandardSchemaV1> {
  /** Validates the request body. Required: what a client sends goes to a model and to tools. */
  readonly body: S
  /** The runnable's input. Default: the validated body. */
  readonly input?: (args: RunArgs<Infer<S>>) => unknown
  /**
   * The run's `RunnableConfig`: `configurable.thread_id`, `context`, `recursionLimit`,
   * `callbacks`. Build it here from `ctx`. Nothing in it comes from the client unless you
   * copy it, and a thread id copied from the client lets one caller read another's thread.
   */
  readonly config?: (args: RunArgs<Infer<S>>) => RunConfig | Promise<RunConfig>
  /** What the streaming route sends. Default: `["updates", "messages"]`. */
  readonly streamMode?: StreamMode | readonly StreamMode[]
  /** The run is aborted after this long, which also stops the model call. Default: 120 seconds. */
  readonly timeoutMs?: number
  /** Refuses the run when a budget is spent, and charges each with what the run used. */
  readonly budget?: TokenBudget | readonly TokenBudget[]
  /** Opens a span per model call. Usually the tracer given to `otel()`. */
  readonly tracer?: TracerLike
  /** The OpenTelemetry context those spans belong under. */
  readonly parentContext?: (req: Request) => unknown
  /** Called once when the run ends, however it ends. */
  readonly onFinish?: (run: RunSummary, args: RunArgs<Infer<S>>) => void | Promise<void>
  readonly meta?: RouteMeta
}

type RunRoute<S extends StandardSchemaV1> = TypedRoute<
  "POST",
  unknown,
  unknown,
  InferIn<S>,
  unknown,
  Response
>

/** A type alias and not an interface, so it fits where `.router()` expects a tree of routes. */
export type AgentRoutes<S extends StandardSchemaV1> = {
  /** `POST <path>`: runs to the end and answers with the result as JSON. */
  readonly invoke: RunRoute<S>
  /** `POST <path>/stream`: server-sent events, one per stream part, then `end` or `error`. */
  readonly stream: RunRoute<S>
}

const DEFAULT_TIMEOUT_MS = 120_000
const DEFAULT_STREAM_MODE: readonly StreamMode[] = ["updates", "messages"]
/** Time for the abort to reach the model and the route to answer, before core's own timeout. */
const TIMEOUT_MARGIN_MS = 5_000

/** What a client is told. Only a `BunnyError` carries a message meant for it. */
function publicError(error: unknown, timedOut: boolean): { code: string; message: string } {
  if (timedOut) return { code: "run_timeout", message: "The run took too long and was stopped." }
  if (error instanceof BunnyError) {
    return { code: error.code ?? "error", message: error.message }
  }
  return { code: "run_failed", message: "The run failed." }
}

/**
 * Serve a runnable:
 *
 * ```ts
 * new Bunny().router({
 *   chat: agentRoutes("/chat", agent, { body: ChatBody }),
 * })
 * ```
 *
 * The run stops when the client disconnects or `timeoutMs` passes, and the model call is
 * aborted with it. Routes take whatever auth the app applies to them.
 */
export function agentRoutes<S extends StandardSchemaV1>(
  path: string,
  runnable: RunnableLike,
  options: AgentRoutesOptions<S>,
): AgentRoutes<S> {
  if (!path.startsWith("/")) {
    throw new TypeError(`agentRoutes: \`path\` must start with "/" (got "${path}").`)
  }
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new TypeError(`agentRoutes: \`timeoutMs\` must be a positive number (got ${timeoutMs}).`)
  }
  const modes = options.streamMode ?? DEFAULT_STREAM_MODE
  const budgets = [options.budget ?? []].flat()
  const meta = options.meta ?? {}

  /** Everything both routes do before and after the run itself. */
  const prepare = async (args: RunArgs<Infer<S>>) => {
    const settle = await Promise.all(
      budgets.map((budget) => budget.begin({ req: args.req, ctx: args.ctx })),
    )
    const startedAt = performance.now()
    const cancel = new AbortController()
    const timeout = AbortSignal.timeout(timeoutMs)
    const signal = AbortSignal.any([args.req.signal, cancel.signal, timeout])
    const usage = trackUsage({
      ...(options.tracer !== undefined && { tracer: options.tracer }),
      ...(options.parentContext !== undefined && {
        parentContext: options.parentContext(args.req),
      }),
    })
    let finished = false
    const finish = async (failed: boolean): Promise<void> => {
      if (finished) return
      finished = true
      const totals = usage.totals()
      const outcome = timeout.aborted
        ? "timeout"
        : signal.aborted
          ? "cancelled"
          : failed
            ? "error"
            : "done"
      // Whatever the outcome, the tokens were spent.
      const results = await Promise.allSettled([
        ...settle.map((charge) => charge(totals)),
        options.onFinish?.(
          { usage: totals, durationMs: performance.now() - startedAt, outcome },
          args,
        ),
      ])
      for (const result of results) {
        if (result.status === "rejected")
          console.error("langchain: after-run step failed", result.reason)
      }
    }
    try {
      const given = (await options.config?.(args)) ?? {}
      const config = {
        ...given,
        signal,
        callbacks: [...(given.callbacks ?? []), ...usage.callbacks],
      }
      const input = options.input ? options.input(args) : args.body
      return { input, config, cancel, timeout, usage, finish }
    } catch (error) {
      await finish(true)
      throw error
    }
  }

  const invoke = route
    .post(path)
    .body(options.body)
    .meta(meta)
    .timeout(timeoutMs + TIMEOUT_MARGIN_MS)
    .handle(async ({ req, ctx, body, params }) => {
      const run = await prepare({
        req,
        ctx,
        body: body as Infer<S>,
        params: params as Record<string, string>,
      })
      let failed = true
      try {
        const result = await runWithRequest(req, () => runnable.invoke(run.input, run.config))
        failed = false
        return new Response(toWire(result), { headers: { "content-type": "application/json" } })
      } catch (error) {
        if (run.timeout.aborted) {
          throw new BunnyError({ status: 504, ...publicError(error, true) })
        }
        throw error
      } finally {
        await run.finish(failed)
      }
    })

  const stream = route
    .post(`${path}/stream`)
    .body(options.body)
    .meta(meta)
    .handle(async ({ req, ctx, body, params }) => {
      // Before the response starts, so a spent budget is a `429` and not an event.
      const run = await prepare({
        req,
        ctx,
        body: body as Infer<S>,
        params: params as Record<string, string>,
      })
      const multiple = typeof modes !== "string"
      const single = typeof modes === "string" ? modes : "updates"

      async function* events(): AsyncGenerator<SseEvent> {
        let failed = true
        try {
          const parts = await runWithRequest(req, () =>
            runnable.stream(run.input, { ...run.config, streamMode: modes }),
          )
          for await (const part of parts) {
            const [mode, chunk] = multiple ? (part as [string, unknown]) : [single, part]
            yield { event: mode, data: toWire(chunk) }
          }
          failed = false
          yield { event: "end", data: JSON.stringify({ usage: run.usage.totals() }) }
        } catch (error) {
          // A client that left reads nothing more, and its abort isn't a failure to report.
          if (req.signal.aborted || run.cancel.signal.aborted) return
          if (!run.timeout.aborted && !(error instanceof BunnyError)) {
            console.error("langchain: run failed", error)
          }
          yield { event: "error", data: JSON.stringify(publicError(error, run.timeout.aborted)) }
        } finally {
          await run.finish(failed)
        }
      }

      const iterator = events()
      const source: AsyncIterableIterator<SseEvent> = {
        [Symbol.asyncIterator]: () => source,
        next: () => iterator.next(),
        // Abort first: a run waiting on a model can't return until its signal fires.
        async return() {
          run.cancel.abort()
          await iterator.return(undefined)
          return { done: true, value: undefined }
        },
      }
      return sse(source)
    })

  return { invoke, stream } as unknown as AgentRoutes<S>
}
