import { type Span, SpanStatusCode, trace } from "@opentelemetry/api"

type Level = "debug" | "info" | "warn" | "error"
export type LogFields = Record<string, string | number | boolean | null | undefined>

/** One JSON object per line on stdout. Never pass secrets or raw request bodies. */
export function log(level: Level, msg: string, fields: LogFields = {}): void {
  console.log(JSON.stringify({ ts: new Date().toISOString(), level, msg, ...fields }))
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
