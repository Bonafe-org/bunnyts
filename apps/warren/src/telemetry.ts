import { metrics, type Span, SpanStatusCode, trace } from "@opentelemetry/api"
import { scrub } from "./secrets.ts"

export { scrub }

type Level = "debug" | "info" | "warn" | "error"
export type LogFields = Record<string, string | number | boolean | null | undefined>

/**
 * One JSON object per line on stdout. Never pass secrets or raw request bodies; text shaped
 * like a credential is masked anyway, as a second barrier (see secrets.ts).
 */
export function log(level: Level, msg: string, fields: LogFields = {}): void {
  console.log(scrub(JSON.stringify({ ts: new Date().toISOString(), level, msg, ...fields })))
}

/** No-op until the process registers an OpenTelemetry SDK. */
const tracer = trace.getTracer("bunny-warren")

export async function withSpan<T>(
  name: string,
  attributes: Record<string, string | number>,
  fn: (span: Span) => Promise<T>,
): Promise<T> {
  return tracer.startActiveSpan(name, { attributes }, async (span) => {
    try {
      return await fn(span)
    } catch (err) {
      span.setStatus({ code: SpanStatusCode.ERROR })
      throw err
    } finally {
      span.end()
    }
  })
}

/** No-ops until the process registers an OpenTelemetry metrics SDK. */
const meter = metrics.getMeter("bunny-warren")

export const instruments = {
  /** Commit of an event to its publication on the broker. */
  relayLatencyMs: meter.createHistogram("warren.relay.latency", { unit: "ms" }),
  /** Commit of an event to the end of a consumer's handler. */
  consumeLatencyMs: meter.createHistogram("warren.consume.latency", { unit: "ms" }),
  handlerFailures: meter.createCounter("warren.consume.failures"),
  deadEvents: meter.createCounter("warren.consume.dead"),
  duplicatesSkipped: meter.createCounter("warren.consume.duplicates"),
}
