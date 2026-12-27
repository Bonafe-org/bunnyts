/**
 * Compile-time assertions for `routePolicy`. Checked by `bun check`, never run: this package's
 * `*.test.ts` files are excluded from it.
 */
import type { TypedRoute } from "@bunnyts/core"
import { Duration, Effect, Schedule } from "effect"
import { TaggedHttpError, effectRoute, routePolicy } from "../index.ts"

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
declare function assertType<_Holds extends true>(): void
type OutputOf<R> = R extends TypedRoute<any, any, any, any, any, infer Output> ? Output : never

class UpstreamDown extends TaggedHttpError("UpstreamDown", {
  status: 503,
  code: "upstream_down",
}) {}

// The schedules people write are accepted as they are.
void routePolicy({ retry: Schedule.exponential("50 millis") })
void routePolicy({ retry: Schedule.jittered(Schedule.spaced(Duration.millis(10))) })
void routePolicy({
  retry: {
    schedule: Schedule.max([Schedule.exponential("50 millis"), Schedule.recurs(5)]),
    times: 5,
    while: (error) => error instanceof UpstreamDown,
    methods: ["GET", "PUT"],
  },
  attemptTimeout: "2 seconds",
  timeout: Duration.seconds(5),
})

// @ts-expect-error a retry needs a schedule
void routePolicy({ retry: { times: 2 } })

// A policy leaves what the route records in its type alone.
const quote = effectRoute
  .get("/quotes/:id")
  .fails(UpstreamDown)
  .use(routePolicy({ retry: Schedule.exponential("50 millis"), timeout: "5 seconds" }))
  .handle(function* ({ params }) {
    yield* Effect.void
    return { id: params.id, price: 42 }
  })
type Success = Exclude<OutputOf<typeof quote>, { readonly __bunny?: unknown }>
assertType<Equal<Success, { id: string; price: number }>>()
