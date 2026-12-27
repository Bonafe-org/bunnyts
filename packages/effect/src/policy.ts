/** Declarative resilience policy for a route: retries driven by a `Schedule`, and time limits. */

import { type AppContext, BunnyError, type HandlerReturn } from "@bunnyts/core"
import { Duration, Effect, type Schedule } from "effect"
import { type EffectMiddleware, effectMiddleware } from "./middleware.ts"

/** Methods that are safe to send again: running the handler twice changes nothing. */
const SAFE_METHODS: readonly string[] = ["GET", "HEAD", "OPTIONS"]
const DEFAULT_RETRIES = 3

/** A `Schedule` that decides when a failed attempt runs again. It is fed the failure. */
export type RetrySchedule = Schedule.Schedule<unknown, any, never, never>

export interface RetryPolicy {
  /** When to run again, such as `Schedule.exponential("50 millis")`. */
  readonly schedule: RetrySchedule
  /**
   * The most times the handler runs again, whatever the schedule says. Default: `3`.
   * A schedule alone can recur forever, and a request must not.
   */
  readonly times?: number
  /**
   * Which failures are worth another attempt. Default: every failure except one that states a
   * status below 500 (a `TaggedHttpError` or `BunnyError`), since asking again won't change it.
   */
  readonly while?: (error: unknown) => boolean
  /**
   * The request methods retried. Default: `GET`, `HEAD` and `OPTIONS`.
   *
   * Adding `POST`, `PUT`, `PATCH` or `DELETE` runs the handler's side effects once per attempt:
   * do it only for a handler that is idempotent.
   */
  readonly methods?: readonly string[]
}

export interface RoutePolicy {
  /** Run the handler again when it fails. A bare `Schedule` uses the defaults of `RetryPolicy`. */
  readonly retry?: RetryPolicy | RetrySchedule
  /** The longest one attempt may take. Past it the attempt is interrupted and fails as a timeout. */
  readonly attemptTimeout?: Duration.Input
  /** The longest the request may take, retries and their waits included. */
  readonly timeout?: Duration.Input
}

function isRetryPolicy(retry: RetryPolicy | RetrySchedule): retry is RetryPolicy {
  return "schedule" in retry
}

/** The HTTP status a failure states, when it states one. */
function statedStatus(error: unknown): number | undefined {
  if (error instanceof BunnyError) return error.status
  if (typeof error === "object" && error !== null && "status" in error) {
    return typeof error.status === "number" ? error.status : undefined
  }
  return undefined
}

/** A failure that states a status below 500 is the caller's to fix, so it is not retried. */
function isWorthRetrying(error: unknown): boolean {
  const status = statedStatus(error)
  return status === undefined || status >= 500
}

function positiveDuration(input: Duration.Input, name: string): Duration.Duration {
  const duration = Duration.fromInput(input)
  if (duration._tag === "None") throw new Error(`routePolicy: ${name} is not a duration`)
  const millis = Duration.toMillis(duration.value)
  if (!Number.isFinite(millis) || millis <= 0) {
    throw new Error(`routePolicy: ${name} must be a positive, finite duration`)
  }
  return duration.value
}

/**
 * Middleware that applies a resilience policy to the routes it covers:
 *
 * ```ts
 * effectRoute
 *   .get("/quotes/:id")
 *   .use(routePolicy({
 *     retry: Schedule.exponential("50 millis"),
 *     attemptTimeout: "2 seconds",
 *     timeout: "5 seconds",
 *   }))
 *   .handle(function* ({ params }) { ... })
 * ```
 *
 * What is registered after it runs again on every attempt. Options are checked when it is
 * created, so a bad one fails at boot.
 */
export function routePolicy(policy: RoutePolicy): EffectMiddleware<AppContext, unknown> {
  const retry =
    policy.retry === undefined
      ? undefined
      : isRetryPolicy(policy.retry)
        ? policy.retry
        : { schedule: policy.retry }
  const times = retry?.times ?? DEFAULT_RETRIES
  if (!Number.isInteger(times) || times < 0) {
    throw new Error("routePolicy: retry.times must be a non-negative integer")
  }
  const retriedMethods = new Set((retry?.methods ?? SAFE_METHODS).map((m) => m.toUpperCase()))
  const shouldRetry = retry?.while ?? isWorthRetrying
  const attemptTimeout =
    policy.attemptTimeout === undefined
      ? undefined
      : positiveDuration(policy.attemptTimeout, "attemptTimeout")
  const timeout =
    policy.timeout === undefined ? undefined : positiveDuration(policy.timeout, "timeout")

  const middleware = effectMiddleware(({ req, next }) => {
    let program: Effect.Effect<HandlerReturn, unknown> = next()
    if (attemptTimeout !== undefined) program = Effect.timeout(program, attemptTimeout)
    if (retry !== undefined && times > 0 && retriedMethods.has(req.method)) {
      program = Effect.retry(program, { schedule: retry.schedule, times, while: shouldRetry })
    }
    return timeout === undefined ? program : Effect.timeout(program, timeout)
  })
  // The policy adds no failure the app has to map: a timeout is answered as a 504 by default.
  return middleware as EffectMiddleware<AppContext, unknown>
}
