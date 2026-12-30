/** Metrics for compute work. No-ops until the process registers an OpenTelemetry SDK. */
import { metrics } from "@opentelemetry/api"

const meter = metrics.getMeter("bunny-warren-compute")

export const instruments = {
  /** Request received to result ready, fallback included. */
  durationMs: meter.createHistogram("warren.compute.duration", { unit: "ms" }),
  /** A preferred backend failed and the next one was tried. */
  fallbacks: meter.createCounter("warren.compute.fallbacks"),
  /** Requests that ended in an error, by code. */
  failures: meter.createCounter("warren.compute.failures"),
}
