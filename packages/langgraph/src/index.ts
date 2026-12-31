/**
 * @bunnyts/langgraph — LangGraph threads behind BunnyTS routes.
 *
 * `graphRoutes()` serves a compiled graph that has a checkpointer: start or continue a thread,
 * stream it, read its state, answer an interrupt, and delete it. A thread belongs to the caller
 * who started it. Graphs, checkpoints, interrupts, and memory stay LangGraph's.
 */

import {
  type AppContext,
  BunnyError,
  type Infer,
  type StandardSchemaV1,
  type TypedRoute,
  noContent,
  route,
} from "@bunnyts/core"
import {
  type AgentRoutesOptions,
  type RunArgs,
  type RunConfig,
  type RunnableLike,
  agentRoutes,
  toWire,
} from "@bunnyts/langchain"
import { Command } from "@langchain/langgraph"

/** A compiled LangGraph graph, as far as these routes use one. */
export interface GraphLike extends RunnableLike {
  getState(config: Record<string, unknown>): Promise<{
    readonly values: unknown
    readonly next: readonly string[]
    readonly tasks: readonly { readonly interrupts?: readonly unknown[] }[]
    readonly config?: { readonly configurable?: Readonly<Record<string, unknown>> }
  }>
  /** Set by `compile({ checkpointer })`. */
  readonly checkpointer?: unknown
}

/** What a run request holds: the input for a new step, or the answer to an interrupt. */
export type RunBody<Input> = { readonly input: Input } | { readonly resume: unknown }

type RunBodySchema<S extends StandardSchemaV1> = StandardSchemaV1<unknown, RunBody<Infer<S>>>

export interface GraphRoutesOptions<
  S extends StandardSchemaV1,
  R extends StandardSchemaV1,
> extends Omit<AgentRoutesOptions<RunBodySchema<S>>, "body" | "input" | "config"> {
  /**
   * Whose thread it is, from `ctx`. Required: without it any caller who knows or guesses a
   * thread's id could read and continue it.
   */
  readonly owner: (args: { readonly req: Request; readonly ctx: AppContext }) => string
  /** Validates `input` in the request body. */
  readonly input: S
  /**
   * Validates `resume` in the request body, the answer to an `interrupt()`. Without it,
   * requests that resume are refused.
   */
  readonly resume?: R
  /** The graph's input for a new step. Default: the validated `input`. */
  readonly toInput?: (args: RunArgs<{ readonly input: Infer<S> }>) => unknown
  /** More `RunnableConfig`, such as `context` or `recursionLimit`. The thread is set for you. */
  readonly config?: (args: RunArgs<RunBody<Infer<S>>>) => RunConfig | Promise<RunConfig>
}

export type GraphRoutes = {
  /** `POST <prefix>/threads/:id/runs` */
  readonly run: TypedRoute<"POST">
  /** `POST <prefix>/threads/:id/runs/stream` */
  readonly stream: TypedRoute<"POST">
  /** `GET <prefix>/threads/:id/state` */
  readonly state: TypedRoute<"GET">
  /** `DELETE <prefix>/threads/:id` */
  readonly remove: TypedRoute<"DELETE">
}

const THREAD_ID = /^[A-Za-z0-9_-]{1,128}$/

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/** A schema for `{ input }` or `{ resume }`, each checked by the schema given for it. */
function runBody<S extends StandardSchemaV1, R extends StandardSchemaV1>(
  input: S,
  resume: R | undefined,
): RunBodySchema<S> {
  const issue = (message: string, path: readonly string[] = []) => ({
    issues: [{ message, path }],
  })
  return {
    "~standard": {
      version: 1,
      vendor: "bunnyts",
      async validate(value) {
        if (!isRecord(value)) return issue("Expected an object with `input` or `resume`.")
        const hasInput = Object.hasOwn(value, "input")
        const hasResume = Object.hasOwn(value, "resume")
        if (hasInput === hasResume) return issue("Send either `input` or `resume`.")
        const [key, schema] = hasInput ? (["input", input] as const) : (["resume", resume] as const)
        if (schema === undefined) return issue("This graph doesn't accept `resume`.", ["resume"])
        const result = await schema["~standard"].validate(value[key])
        if (result.issues) {
          return {
            issues: result.issues.map((found) => ({
              message: found.message,
              path: [key, ...(found.path ?? [])],
            })),
          }
        }
        return {
          value: (hasInput ? { input: result.value } : { resume: result.value }) as RunBody<
            Infer<S>
          >,
        }
      },
    },
  }
}

/**
 * Serve a graph's threads:
 *
 * ```ts
 * new Bunny().router({
 *   assistant: graphRoutes("/assistant", graph, {
 *     owner: ({ ctx }) => ctx.user.id,
 *     input: Input,
 *   }),
 * })
 * ```
 *
 * The client chooses a thread's id, and the thread is stored under the owner and that id
 * together, so the same id from two callers is two threads.
 */
export function graphRoutes<S extends StandardSchemaV1, R extends StandardSchemaV1 = never>(
  prefix: string,
  graph: GraphLike,
  options: GraphRoutesOptions<S, R>,
): GraphRoutes {
  if (prefix !== "" && !prefix.startsWith("/")) {
    throw new TypeError(
      `graphRoutes: \`prefix\` must be empty or start with "/" (got "${prefix}").`,
    )
  }
  if (!graph.checkpointer) {
    throw new TypeError(
      "graphRoutes: the graph has no checkpointer, so it can't keep a thread. Fix: `compile({ checkpointer })`.",
    )
  }
  const { owner, input, resume, toInput, config: moreConfig, ...runOptions } = options
  const thread = `${prefix}/threads/:id`

  /** The id LangGraph stores the thread under. One caller can't produce another's. */
  const threadConfig = (args: {
    readonly req: Request
    readonly ctx: AppContext
    readonly params: Readonly<Record<string, string>>
  }): { configurable: { thread_id: string } } => {
    const id = args.params.id ?? ""
    if (!THREAD_ID.test(id)) {
      throw new BunnyError({
        status: 400,
        code: "invalid_thread_id",
        message: "A thread id is 1 to 128 letters, digits, `-` or `_`.",
      })
    }
    const who = owner(args)
    if (typeof who !== "string" || who === "") {
      // An empty owner would put every caller's threads in one place.
      throw new BunnyError({
        status: 401,
        code: "unauthorized",
        message: "Sign in to use threads.",
      })
    }
    return { configurable: { thread_id: JSON.stringify([who, id]) } }
  }

  const runs = agentRoutes<RunBodySchema<S>>(`${thread}/runs`, graph, {
    ...runOptions,
    body: runBody(input, resume),
    input: (args) => {
      const { body } = args
      if ("resume" in body) return new Command({ resume: body.resume })
      return toInput ? toInput({ ...args, body }) : body.input
    },
    config: async (args) => {
      const more = (await moreConfig?.(args)) ?? {}
      const { configurable } = threadConfig(args)
      return {
        ...more,
        configurable: { ...(isRecord(more.configurable) && more.configurable), ...configurable },
      }
    },
  })

  const state = route
    .get(`${thread}/state`)
    .meta(options.meta ?? {})
    .handle(async ({ req, ctx, params }) => {
      const snapshot = await graph.getState(threadConfig({ req, ctx, params }))
      if (snapshot.config?.configurable?.checkpoint_id === undefined) {
        throw new BunnyError({ status: 404, code: "thread_not_found", message: "No such thread." })
      }
      const body = {
        values: snapshot.values,
        next: snapshot.next,
        interrupts: snapshot.tasks.flatMap((task) => task.interrupts ?? []),
      }
      return new Response(toWire(body), { headers: { "content-type": "application/json" } })
    })

  const remove = route
    .delete(thread)
    .meta(options.meta ?? {})
    .handle(async ({ req, ctx, params }) => {
      const { configurable } = threadConfig({ req, ctx, params })
      const saver = graph.checkpointer as { deleteThread?(id: string): Promise<void> }
      if (typeof saver.deleteThread !== "function") {
        throw new BunnyError({
          status: 501,
          code: "delete_unsupported",
          message: "This graph's checkpointer can't delete a thread.",
        })
      }
      await saver.deleteThread(configurable.thread_id)
      return noContent()
    })

  return { run: runs.invoke, stream: runs.stream, state, remove } as unknown as GraphRoutes
}
