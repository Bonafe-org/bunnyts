/** Token counts for a run, read from what the models report, and a span per model call. */

/** Tokens a model reported. `cacheReadTokens` is part of `inputTokens`. */
export interface Usage {
  readonly inputTokens: number
  readonly outputTokens: number
  readonly totalTokens: number
  readonly cacheReadTokens: number
}

export interface UsageTotals {
  readonly total: Usage
  /** Keyed by the model name the provider package reports, or `"unknown"`. */
  readonly byModel: Readonly<Record<string, Usage>>
  /** Model calls that ended, with or without usage. */
  readonly calls: number
  /** Model calls that reported no usage, so the totals are a lower bound. */
  readonly callsWithoutUsage: number
}

/** The part of an OpenTelemetry `Span` this package drives. */
export interface SpanLike {
  setAttribute(key: string, value: string | number | boolean): unknown
  setStatus(status: { code: number; message?: string }): unknown
  end(): void
}

/** The part of an OpenTelemetry `Tracer` this package drives. `provider.getTracer(name)` fits. */
export interface TracerLike {
  startSpan(name: string, options?: { kind?: number }, context?: unknown): SpanLike
}

export interface TrackUsageOptions {
  /** Opens a span for each model call, with the model's name and its token counts. Never prompts. */
  readonly tracer?: TracerLike
  /** The OpenTelemetry context the spans belong under, such as the request's server span. */
  readonly parentContext?: unknown
}

/** A LangChain callback handler, as far as this package implements one. */
export interface UsageCallbacks {
  readonly name: string
  handleChatModelStart(...args: readonly unknown[]): void
  handleLLMStart(...args: readonly unknown[]): void
  handleLLMEnd(output: unknown, runId: string): void
  handleLLMError(error: unknown, runId: string): void
}

export interface UsageTracker {
  /** Pass as `callbacks` in a `RunnableConfig`. */
  readonly callbacks: readonly [UsageCallbacks]
  totals(): UsageTotals
}

const ZERO: Usage = { inputTokens: 0, outputTokens: 0, totalTokens: 0, cacheReadTokens: 0 }
const SPAN_KIND_CLIENT = 2
const STATUS_OK = 1
const STATUS_ERROR = 2

const add = (a: Usage, b: Usage): Usage => ({
  inputTokens: a.inputTokens + b.inputTokens,
  outputTokens: a.outputTokens + b.outputTokens,
  totalTokens: a.totalTokens + b.totalTokens,
  cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
})

const count = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined

/** `usage_metadata` of the generated message, or the older `llmOutput.tokenUsage`. */
function readUsage(output: unknown): Usage | undefined {
  const generations = record(output)?.generations
  const first =
    Array.isArray(generations) && Array.isArray(generations[0]) ? generations[0][0] : undefined
  const metadata = record(record(record(first)?.message)?.usage_metadata)
  if (metadata !== undefined) {
    const input = count(metadata.input_tokens)
    const out = count(metadata.output_tokens)
    return {
      inputTokens: input,
      outputTokens: out,
      totalTokens: count(metadata.total_tokens) || input + out,
      cacheReadTokens: count(record(metadata.input_token_details)?.cache_read),
    }
  }
  const legacy = record(record(record(output)?.llmOutput)?.tokenUsage)
  if (legacy === undefined) return undefined
  const input = count(legacy.promptTokens)
  const out = count(legacy.completionTokens)
  return {
    inputTokens: input,
    outputTokens: out,
    totalTokens: count(legacy.totalTokens) || input + out,
    cacheReadTokens: 0,
  }
}

/** The model's name as the provider package tags the run (`ls_model_name`). */
function modelName(args: readonly unknown[]): string {
  // (llm, input, runId, parentRunId, extraParams, tags, metadata, runName)
  const name = record(args[6])?.ls_model_name ?? record(record(args[4])?.invocation_params)?.model
  return typeof name === "string" && name !== "" ? name : "unknown"
}

/**
 * Counts the tokens of every model call made with its `callbacks`:
 *
 * ```ts
 * const usage = trackUsage()
 * await agent.invoke(input, { callbacks: [...usage.callbacks] })
 * usage.totals().total.totalTokens
 * ```
 *
 * It reads what the provider reports. A model that reports nothing counts as zero, and
 * `callsWithoutUsage` says how many did.
 */
export function trackUsage(options: TrackUsageOptions = {}): UsageTracker {
  const { tracer, parentContext } = options
  const running = new Map<string, { readonly model: string; readonly span?: SpanLike }>()
  const byModel: Record<string, Usage> = {}
  let calls = 0
  let callsWithoutUsage = 0

  const start = (...args: readonly unknown[]): void => {
    const runId = args[2]
    if (typeof runId !== "string") return
    const model = modelName(args)
    const span = tracer?.startSpan(`chat ${model}`, { kind: SPAN_KIND_CLIENT }, parentContext)
    span?.setAttribute("gen_ai.operation.name", "chat")
    span?.setAttribute("gen_ai.request.model", model)
    running.set(runId, { model, ...(span !== undefined && { span }) })
  }

  return {
    callbacks: [
      {
        name: "@bunnyts/langchain",
        handleChatModelStart: start,
        handleLLMStart: start,
        handleLLMEnd(output, runId) {
          const call = running.get(runId)
          running.delete(runId)
          const model = call?.model ?? "unknown"
          const usage = readUsage(output)
          calls += 1
          if (usage === undefined) callsWithoutUsage += 1
          else byModel[model] = add(byModel[model] ?? ZERO, usage)
          if (call?.span === undefined) return
          if (usage !== undefined) {
            call.span.setAttribute("gen_ai.usage.input_tokens", usage.inputTokens)
            call.span.setAttribute("gen_ai.usage.output_tokens", usage.outputTokens)
          }
          call.span.setStatus({ code: STATUS_OK })
          call.span.end()
        },
        handleLLMError(error, runId) {
          const call = running.get(runId)
          running.delete(runId)
          if (call?.span === undefined) return
          // The class only: a provider's message can quote the prompt.
          const name = error instanceof Error ? error.name : "Error"
          call.span.setStatus({ code: STATUS_ERROR, message: name })
          call.span.end()
        },
      },
    ],
    totals() {
      return {
        total: Object.values(byModel).reduce(add, ZERO),
        byModel: { ...byModel },
        calls,
        callsWithoutUsage,
      }
    },
  }
}
