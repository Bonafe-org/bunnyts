/**
 * @bunnyts/effect-otel — sends Effect spans through an OpenTelemetry tracer, under the request's span.
 *
 * `@bunnyts/otel` opens one server span per request, and Effect keeps its own spans
 * (`Effect.withSpan`, `Effect.fn`) in a tracer that exports nothing. `effectOtel()` joins them:
 * inside a request, Effect spans are created by your OTel tracer as children of that server span.
 */

import type { AppContext } from "@bunnyts/core"
import { type EffectMiddleware, effectMiddleware } from "@bunnyts/effect"
import { traceHeaders } from "@bunnyts/otel"
import { Cause, Effect, Exit, Layer, Option, Tracer } from "effect"

/** The identity of an OpenTelemetry span, as `span.spanContext()` returns it. */
export interface OtelSpanContext {
  readonly traceId: string
  readonly spanId: string
  readonly traceFlags: number
  readonly isRemote?: boolean
}

/** The part of OpenTelemetry's `Context` that starting a span needs. */
export interface OtelContext {
  getValue(key: symbol): unknown
  setValue(key: symbol, value: unknown): OtelContext
  deleteValue(key: symbol): OtelContext
}

/** A time as OpenTelemetry takes it: `[seconds, nanoseconds]` since the epoch. */
type OtelTime = [seconds: number, nanoseconds: number]

/** The part of an OpenTelemetry `Span` this bridge drives. */
export interface OtelSpan {
  spanContext(): OtelSpanContext
  setAttribute(key: string, value: OtelAttribute): unknown
  setStatus(status: { code: number; message?: string }): unknown
  addEvent(name: string, attributes?: Record<string, OtelAttribute>, time?: OtelTime): unknown
  recordException(error: Error | string, time?: OtelTime): unknown
  end(time?: OtelTime): void
}

/** The part of an OpenTelemetry `Tracer` this bridge drives. `provider.getTracer(name)` fits. */
export interface OtelTracer {
  startSpan(
    name: string,
    options?: {
      kind?: number
      root?: boolean
      startTime?: OtelTime
      links?: { context: OtelSpanContext; attributes?: Record<string, OtelAttribute> }[]
    },
    context?: OtelContext,
  ): OtelSpan
}

/** What OpenTelemetry accepts as an attribute value. */
export type OtelAttribute = string | number | boolean | string[] | number[] | boolean[]

/** `@opentelemetry/api` looks the active span up under this key. */
const SPAN_KEY = Symbol.for("OpenTelemetry Context Key SPAN")
const STATUS_ERROR = 2
const SAMPLED = 1
const TRACEPARENT = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/

/** `SpanKind` in `@opentelemetry/api`. */
const SPAN_KINDS: Readonly<Record<Tracer.SpanKind, number>> = {
  internal: 0,
  server: 1,
  client: 2,
  producer: 3,
  consumer: 4,
}

function toOtelTime(nanoseconds: bigint): OtelTime {
  return [Number(nanoseconds / 1_000_000_000n), Number(nanoseconds % 1_000_000_000n)]
}

function isPrimitive(value: unknown): value is string | number | boolean {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
}

/** OpenTelemetry drops what it can't store, so anything else is sent as text. */
function toOtelAttribute(value: unknown): OtelAttribute {
  if (isPrimitive(value)) return value
  if (Array.isArray(value) && value.length > 0) {
    const kind = typeof value[0]
    if (isPrimitive(value[0]) && value.every((item) => typeof item === kind)) {
      return value as OtelAttribute
    }
  }
  if (typeof value === "bigint" || typeof value === "symbol" || value === undefined) {
    return String(value)
  }
  try {
    return JSON.stringify(value) ?? String(value)
  } catch {
    return String(value)
  }
}

function toOtelAttributes(attributes: Record<string, unknown>): Record<string, OtelAttribute> {
  const out: Record<string, OtelAttribute> = {}
  for (const [key, value] of Object.entries(attributes)) out[key] = toOtelAttribute(value)
  return out
}

function spanContextOf(span: Tracer.AnySpan): OtelSpanContext {
  return {
    traceId: span.traceId,
    spanId: span.spanId,
    traceFlags: span.sampled ? SAMPLED : 0,
    isRemote: span._tag === "ExternalSpan",
  }
}

/** A context whose active span is `parent`, which is how OpenTelemetry is told a span's parent. */
function contextWithParent(parent: OtelSpanContext): OtelContext {
  const make = (values: ReadonlyMap<symbol, unknown>): OtelContext => ({
    getValue: (key) => values.get(key),
    setValue: (key, value) => make(new Map(values).set(key, value)),
    deleteValue: (key) => make(new Map([...values].filter(([k]) => k !== key))),
  })
  return make(new Map([[SPAN_KEY, { spanContext: () => parent, isRecording: () => false }]]))
}

/** An Effect span backed by an OpenTelemetry span. */
class BridgedSpan implements Tracer.Span {
  readonly _tag = "Span" as const
  readonly name: string
  readonly spanId: string
  readonly traceId: string
  readonly parent: Option.Option<Tracer.AnySpan>
  readonly annotations: Tracer.Span["annotations"]
  readonly links: Tracer.SpanLink[]
  readonly sampled: boolean
  readonly kind: Tracer.SpanKind
  readonly attributes: Map<string, unknown> = new Map()
  status: Tracer.SpanStatus
  readonly #span: OtelSpan

  constructor(tracer: OtelTracer, options: Parameters<Tracer.Tracer["span"]>[0]) {
    const parent = Option.getOrUndefined(options.parent)
    this.#span = tracer.startSpan(
      options.name,
      {
        kind: SPAN_KINDS[options.kind],
        startTime: toOtelTime(options.startTime),
        ...(parent === undefined && { root: true }),
        ...(options.links.length > 0 && { links: options.links.map(toOtelLink) }),
      },
      parent === undefined ? undefined : contextWithParent(spanContextOf(parent)),
    )
    const context = this.#span.spanContext()
    this.name = options.name
    this.spanId = context.spanId
    this.traceId = context.traceId
    this.parent = options.parent
    this.annotations = options.annotations
    this.links = options.links
    // The OpenTelemetry sampler has the last word.
    this.sampled = (context.traceFlags & SAMPLED) === SAMPLED
    this.kind = options.kind
    this.status = { _tag: "Started", startTime: options.startTime }
  }

  end(endTime: bigint, exit: Exit.Exit<unknown, unknown>): void {
    this.status = { _tag: "Ended", startTime: this.status.startTime, endTime, exit }
    if (Exit.isFailure(exit)) {
      if (Cause.hasInterruptsOnly(exit.cause)) {
        this.#span.setAttribute("effect.interrupted", true)
      } else {
        const error = Cause.squash(exit.cause)
        this.#span.recordException(error instanceof Error ? error : String(error))
        this.#span.setStatus({
          code: STATUS_ERROR,
          message: error instanceof Error ? error.message : String(error),
        })
      }
    }
    this.#span.end(toOtelTime(endTime))
  }

  attribute(key: string, value: unknown): void {
    this.attributes.set(key, value)
    this.#span.setAttribute(key, toOtelAttribute(value))
  }

  event(name: string, startTime: bigint, attributes?: Record<string, unknown>): void {
    this.#span.addEvent(
      name,
      attributes === undefined ? undefined : toOtelAttributes(attributes),
      toOtelTime(startTime),
    )
  }

  /** OpenTelemetry fixes a span's links when it starts, so later ones are kept on the Effect side only. */
  addLinks(links: ReadonlyArray<Tracer.SpanLink>): void {
    this.links.push(...links)
  }
}

function toOtelLink(link: Tracer.SpanLink): {
  context: OtelSpanContext
  attributes: Record<string, OtelAttribute>
} {
  return { context: spanContextOf(link.span), attributes: toOtelAttributes(link.attributes) }
}

/**
 * An Effect `Tracer` that creates its spans with an OpenTelemetry tracer. Use it where there is
 * no request, such as a background job: `Effect.withTracer(otelTracer(tracer))`.
 */
export function otelTracer(tracer: OtelTracer): Tracer.Tracer {
  return Tracer.make({ span: (options) => new BridgedSpan(tracer, options) })
}

/** A Layer that makes `otelTracer(tracer)` the tracer of everything it is provided to. */
export function otelTracerLayer(tracer: OtelTracer): Layer.Layer<never> {
  return Layer.succeed(Tracer.Tracer, otelTracer(tracer))
}

/** The request's server span, as the parent of the Effect spans created while handling it. */
function requestSpan(req: Request): Tracer.ExternalSpan | undefined {
  const match = TRACEPARENT.exec(traceHeaders({ req }).traceparent ?? "")
  if (match === null) return undefined
  return Tracer.externalSpan({
    traceId: match[1]!,
    spanId: match[2]!,
    sampled: (Number.parseInt(match[3]!, 16) & SAMPLED) === SAMPLED,
  })
}

export interface EffectOtelConfig {
  /** The OpenTelemetry tracer to create Effect spans with: usually the one given to `otel()`. */
  readonly tracer: OtelTracer
}

/**
 * Middleware that exports the Effect spans of a request through `tracer`, as children of the
 * server span `otel()` opened. Register it after `otel()`:
 *
 * ```ts
 * bunnyEffect()
 *   .use(otel({ tracer }))
 *   .use(effectOtel({ tracer }))
 * ```
 *
 * Without `otel()` before it, or when `otel()` has no tracer, the Effect spans are still
 * exported, each request starting its own trace.
 */
export function effectOtel(config: EffectOtelConfig): EffectMiddleware<AppContext, unknown> {
  const tracer = otelTracer(config.tracer)
  const middleware = effectMiddleware(({ req, next }) => {
    const traced = Effect.provideService(next(), Tracer.Tracer, tracer)
    const parent = requestSpan(req)
    return parent === undefined ? traced : Effect.provideService(traced, Tracer.ParentSpan, parent)
  })
  // `next()` is typed as failing with `unknown`; this middleware adds no failure of its own,
  // and saying so keeps the app's typed errors (`.catchTags()`) intact.
  return middleware as EffectMiddleware<AppContext, unknown>
}
