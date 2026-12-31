/**
 * Runs a LangGraph.js graph as a Warren task.
 *
 * Warren decides who may run what and for how much; the graph decides what the agent
 * does. This file is the seam: one task is one LangGraph thread, the worker lease is
 * what keeps a thread to a single runner, budget is reserved before the first model
 * call, and every model call is reported to the usage ledger before the next one starts.
 */
import type { CallbackHandlerMethods } from "@langchain/core/callbacks/base"
import type { LLMResult } from "@langchain/core/outputs"
import {
  assertTokenSafeUrl,
  PermanentFailure,
  reveal,
  type TaskContext,
  type TaskHandler,
} from "bunny-warren/worker"
import { withinExecution } from "./execution.ts"

/** The parts of a compiled LangGraph graph the adapter uses. Compile it with a checkpointer. */
export interface Graph {
  getState(config: RunConfig): Promise<{
    readonly values: unknown
    readonly next: readonly string[]
    readonly config?: { readonly configurable?: Record<string, unknown> }
    readonly tasks?: readonly { readonly interrupts?: readonly unknown[] }[]
  }>
  stream(input: unknown, config: RunConfig): Promise<AsyncIterable<unknown>>
}

interface RunConfig {
  configurable: { thread_id: string }
  signal?: AbortSignal
  recursionLimit?: number
  callbacks?: CallbackHandlerMethods[]
  streamMode?: "updates"
}

export interface Limits {
  /** Tokens of every kind, added up, for one attempt. */
  readonly maxTokens: number
  /** Estimated cost for one attempt, in millionths of `currency`. Needs priced models. */
  readonly maxCostMicros?: number
  readonly currency?: string
  readonly maxModelCalls: number
  /** Graph steps (LangGraph's recursion limit). */
  readonly maxSteps: number
  readonly timeoutMs: number
}

export interface AdapterOptions {
  readonly graph: Graph
  /**
   * Base URL of the Warren API. The adapter authenticates with the credential of each
   * execution, so it never holds the worker's own token.
   */
  readonly warren: { readonly baseUrl: string }
  /** Ceilings. A task may ask for less in `input.limits`, never for more. */
  readonly limits: Limits
  /**
   * Ask Warren before every model call and wait when it says to. Use it when provider
   * limits are entered in Warren. Set the models' own retries to zero, or two layers
   * will retry the same rate limit.
   */
  readonly pacing?: { readonly priority: "critical" | "high" | "normal" | "low" | "background" }
  /** Turns the final graph state into the task result. Must be JSON. */
  readonly output?: (values: unknown) => Record<string, unknown>
  readonly onLog?: (message: string) => void
}

class LimitReached extends Error {}

const LIMIT_KEYS = ["maxTokens", "maxCostMicros", "maxModelCalls", "maxSteps", "timeoutMs"] as const

/** The task's own limits, each capped by the adapter's ceiling. */
function effectiveLimits(ceiling: Limits, asked: unknown): Limits {
  const out: Record<string, unknown> = { ...ceiling }
  if (typeof asked === "object" && asked !== null) {
    for (const key of LIMIT_KEYS) {
      const want = (asked as Record<string, unknown>)[key]
      const cap = ceiling[key]
      if (typeof want === "number" && Number.isInteger(want) && want >= 0 && cap !== undefined) {
        out[key] = Math.min(want, cap)
      }
    }
  }
  return out as unknown as Limits
}

/** A stable UUID for a name, so retries of the same request reuse the same id. */
function uuidFor(name: string): string {
  const h = new Bun.CryptoHasher("sha256").update(name).digest("hex")
  const variant = ((Number.parseInt(h[16]!, 16) & 0x3) | 0x8).toString(16)
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`
}

const slug = (s: unknown, fallback: string): string => {
  const v =
    typeof s === "string"
      ? s
          .toLowerCase()
          .replace(/[^a-z0-9._-]+/g, "-")
          .slice(0, 64)
      : ""
  return /^[a-z0-9]/.test(v) ? v : fallback
}

interface Usage {
  input_tokens?: number
  output_tokens?: number
  input_token_details?: { cache_read?: number; cache_creation?: number }
  output_token_details?: { reasoning?: number }
}

export function langGraphHandler(o: AdapterOptions): TaskHandler {
  const log = o.onLog ?? (() => {})
  assertTokenSafeUrl(o.warren.baseUrl)

  async function apiAs(
    credential: TaskContext["credential"],
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ status: number; json: any }> {
    const res = await fetch(`${o.warren.baseUrl}${path}`, {
      method,
      headers: { authorization: `Bearer ${reveal(credential)}` },
      // A redirect could carry the token to another host.
      redirect: "error",
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    return { status: res.status, json: await res.json().catch(() => null) }
  }

  // Tools called by the graph find the execution they belong to here (execution.ts).
  return (ctx: TaskContext): Promise<Record<string, unknown>> =>
    withinExecution({ credential: ctx.credential, projectId: ctx.task.projectId }, () => run(ctx))

  async function run(ctx: TaskContext): Promise<Record<string, unknown>> {
    const { task, attempt } = ctx
    const api = (method: string, path: string, body?: unknown) =>
      apiAs(ctx.credential, method, path, body)
    const project = `/v1/projects/${task.projectId}`
    const config = { configurable: { thread_id: task.id } }
    const finish = (values: unknown, extra: Record<string, unknown>): Record<string, unknown> => ({
      output: (o.output ?? ((v) => JSON.parse(JSON.stringify(v ?? null))))(values),
      ...extra,
    })

    // What is already saved decides what to do: start, continue, or nothing.
    const saved = await o.graph.getState(config)
    const exists = saved.config?.configurable?.["checkpoint_id"] !== undefined
    if (exists && saved.tasks?.some((t) => (t.interrupts?.length ?? 0) > 0)) {
      throw new PermanentFailure(
        "the workflow is waiting for input, which this adapter cannot give",
      )
    }
    if (exists && saved.next.length === 0) {
      return finish(saved.values, {
        resumed: true,
        alreadyFinished: true,
        modelCalls: 0,
        tokens: 0,
      })
    }

    const limits = effectiveLimits(o.limits, task.input["limits"])
    const reservationId = uuidFor(`reservation:${task.id}:${attempt}`)
    const reserved = await api("POST", `${project}/reservations`, {
      id: reservationId,
      taskId: task.id,
      executionId: `${task.id}:${attempt}`,
      maxTokens: limits.maxTokens,
      ...(limits.maxCostMicros !== undefined &&
        limits.currency !== undefined && {
          maxCostMicros: limits.maxCostMicros,
          currency: limits.currency,
        }),
      ttlSeconds: Math.min(86_400, Math.ceil(limits.timeoutMs / 1000) + 60),
    })
    if (reserved.status === 409) {
      const why = (reserved.json?.denials ?? [])
        .map((d: any) => `${d.scope} ${d.metric} budget: ${d.reason}, ${d.remaining} left`)
        .join("; ")
      throw new PermanentFailure(`budget does not allow this run (${why})`)
    }
    if (reserved.status !== 201)
      throw new Error(`reservation failed with status ${reserved.status}`)

    const stop = new AbortController()
    const signal = AbortSignal.any([ctx.signal, stop.signal, AbortSignal.timeout(limits.timeoutMs)])
    const models = new Map<string, { provider: string; model: string; admission: string | null }>()
    let pacedMs = 0
    /** Waits until Warren admits the call. Returns the admission id. */
    const admitCall = async (
      provider: string,
      model: string,
      estimatedInputTokens: number,
    ): Promise<string> => {
      const id = Bun.randomUUIDv7()
      for (;;) {
        signal.throwIfAborted()
        const r = await api("POST", `/v1/governor/providers/${provider}/admissions`, {
          id,
          projectId: task.projectId,
          model,
          priority: o.pacing!.priority,
          estimatedInputTokens,
        })
        if (r.status === 200) return id
        if (r.status !== 429) throw new Error(`admission failed with status ${r.status}`)
        const wait = Number(r.json?.retryAfterMs ?? 1000)
        pacedMs += wait
        ctx.progress({
          message: `waiting ${Math.ceil(wait / 1000)} s for ${provider}: ${r.json?.reason}`,
        })
        await new Promise<void>((resolve) => {
          const t = setTimeout(resolve, wait)
          signal.addEventListener("abort", () => (clearTimeout(t), resolve()), { once: true })
        })
      }
    }
    const finishCall = async (runId: string, body: Record<string, unknown>): Promise<void> => {
      const admission = models.get(runId)?.admission
      if (admission === null || admission === undefined) return
      const provider = models.get(runId)!.provider
      await api("POST", `/v1/governor/providers/${provider}/admissions/${admission}`, body).catch(
        () => null,
      )
    }
    let modelCalls = 0
    let unreportedCalls = 0
    let tokens = 0
    let costMicros = 0
    const over = (message: string): never => {
      const err = new LimitReached(message)
      stop.abort(err)
      throw err
    }

    const accounting: CallbackHandlerMethods & { raiseError: boolean; awaitHandlers: boolean } = {
      // Errors here must stop the run, and the next model call must wait for the report.
      raiseError: true,
      awaitHandlers: true,
      async handleChatModelStart(_llm, messages, runId, _parent, extra, _tags, metadata) {
        if (modelCalls >= limits.maxModelCalls) {
          over(`model call limit reached (${limits.maxModelCalls})`)
        }
        modelCalls++
        const provider = slug(metadata?.["ls_provider"], "unknown")
        const model = slug(metadata?.["ls_model_name"] ?? extra?.["invocation_params"], "unknown")
        // A rough size for pacing only: about four characters per token. Never billed.
        const guess = Math.ceil(JSON.stringify(messages).length / 4)
        const admission = o.pacing === undefined ? null : await admitCall(provider, model, guess)
        models.set(runId, { provider, model, admission })
      },
      async handleLLMError(err: unknown, runId: string) {
        const e = err as { status?: number; headers?: Record<string, string> | Headers }
        const header =
          e.headers instanceof Headers ? e.headers.get("retry-after") : e.headers?.["retry-after"]
        const seconds = Number(header)
        const known = header != null && Number.isFinite(seconds) && seconds >= 0
        await finishCall(
          runId,
          e.status === 429
            ? {
                outcome: "rate_limited",
                ...(known && { retryAfterMs: Math.round(seconds * 1000) }),
              }
            : { outcome: "error" },
        )
        models.delete(runId)
      },
      async handleLLMEnd(output: LLMResult, runId: string) {
        const meta = models.get(runId) ?? { provider: "unknown", model: "unknown", admission: null }
        const message = (
          output.generations[0]?.[0] as { message?: { usage_metadata?: Usage } } | undefined
        )?.message
        const usage = message?.usage_metadata
        await finishCall(runId, {
          outcome: "ok",
          ...(usage !== undefined && {
            inputTokens: usage.input_tokens ?? 0,
            outputTokens: usage.output_tokens ?? 0,
          }),
        })
        models.delete(runId)
        if (usage === undefined) {
          // The model gave no numbers. Nothing is invented; the gap is reported.
          unreportedCalls++
          return
        }
        const cacheRead = usage.input_token_details?.cache_read ?? 0
        const cacheWrite = usage.input_token_details?.cache_creation ?? 0
        const body = {
          id: runId,
          provider: meta.provider,
          model: meta.model,
          runtime: "langgraph",
          taskId: task.id,
          executionId: `${task.id}:${attempt}`,
          reservationId,
          attempt,
          // LangChain counts cached tokens inside input_tokens; Warren keeps them apart.
          inputTokens: Math.max(0, (usage.input_tokens ?? 0) - cacheRead - cacheWrite),
          outputTokens: usage.output_tokens ?? 0,
          cacheReadTokens: cacheRead,
          cacheWriteTokens: cacheWrite,
          ...(usage.output_token_details?.reasoning !== undefined && {
            reasoningTokens: usage.output_token_details.reasoning,
          }),
          source: "provider_reported",
          providerUsage: usage as Record<string, unknown>,
        }
        const r = await api("POST", `${project}/usage`, body)
        // Spending that cannot be accounted for must not continue.
        if (r.status !== 201 && r.status !== 200) {
          throw new Error(`usage report failed with status ${r.status}`)
        }
        tokens += body.inputTokens + body.outputTokens + cacheRead + cacheWrite
        costMicros += Number(r.json?.usage?.estimatedCostMicros ?? 0)
        if (tokens > limits.maxTokens)
          over(`token limit reached (${tokens} of ${limits.maxTokens})`)
        if (limits.maxCostMicros !== undefined && costMicros > limits.maxCostMicros) {
          over(`cost limit reached (${costMicros} of ${limits.maxCostMicros})`)
        }
      },
    }

    try {
      const stream = await o.graph.stream(exists ? null : (task.input["input"] ?? {}), {
        ...config,
        signal,
        recursionLimit: limits.maxSteps,
        callbacks: [accounting],
        streamMode: "updates",
      })
      for await (const update of stream) {
        const steps = Object.keys((update ?? {}) as Record<string, unknown>)
        if (steps.includes("__interrupt__")) {
          throw new PermanentFailure("the workflow asked for input, which this adapter cannot give")
        }
        ctx.progress({ message: `step ${steps.join(", ")}` })
      }
      const done = await o.graph.getState(config)
      return finish(done.values, {
        resumed: exists,
        modelCalls,
        tokens,
        estimatedCostMicros: costMicros,
        ...(o.pacing !== undefined && { pacedMs }),
        ...(unreportedCalls > 0 && { modelCallsWithoutUsage: unreportedCalls }),
      })
    } catch (err) {
      // Warren cancelled the task or took the lease away: let the worker report that.
      if (ctx.signal.aborted) throw err
      const limit = stop.signal.aborted ? stop.signal.reason : err
      if (limit instanceof LimitReached) throw new PermanentFailure(limit.message)
      if (signal.aborted) throw new PermanentFailure(`time limit reached (${limits.timeoutMs} ms)`)
      if ((err as Error).name === "GraphRecursionError") {
        throw new PermanentFailure(`step limit reached (${limits.maxSteps})`)
      }
      throw err
    } finally {
      // Gives back what was not used. If this fails, the reservation expires by itself.
      const settled = await api("POST", `${project}/reservations/${reservationId}/settle`).catch(
        () => null,
      )
      if (settled?.status !== 200) log(`could not settle reservation ${reservationId}`)
    }
  }
}
