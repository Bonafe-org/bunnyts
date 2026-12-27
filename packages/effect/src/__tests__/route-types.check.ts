/**
 * Compile-time assertions for what `effectRoute` records in a route's type. Checked by
 * `bun check`, never run: this package's `*.test.ts` and `*.test-d.ts` are excluded from it.
 */
import { ok } from "@bunnyts/core"
import type { TypedRoute } from "@bunnyts/core"
import { Effect } from "effect"
import { TaggedHttpError, effectRoute } from "../index.ts"
import type { HttpErrorBody } from "../index.ts"

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
declare function assertType<_Holds extends true>(): void

type OutputOf<R> = R extends TypedRoute<any, any, any, any, any, infer Output> ? Output : never

class UserNotFound extends TaggedHttpError("UserNotFound", {
  status: 404,
  code: "user_not_found",
})<{ readonly id: string }> {}

class Forbidden extends TaggedHttpError("Forbidden", { status: 403 }) {}

// A class states its status as a literal, and its code when one is given.
assertType<Equal<typeof UserNotFound.contract.status, 404>>()
assertType<Equal<typeof UserNotFound.contract.code, "user_not_found">>()
assertType<Equal<typeof Forbidden.contract.status, 403>>()
// Without a code it is the tag in snake_case, which only the runtime knows.
assertType<Equal<typeof Forbidden.contract.code, string>>()

// Still constructible with its own fields, and still a tagged error.
const instance = new UserNotFound({ id: "u_1" })
assertType<Equal<typeof instance._tag, "UserNotFound">>()
assertType<Equal<typeof instance.id, string>>()

// function* handler: the route records what the generator returns.
const generator = effectRoute.get("/users/:id").handle(function* ({ params }) {
  yield* Effect.void
  return { id: params.id, admin: false }
})
assertType<Equal<OutputOf<typeof generator>, { id: string; admin: boolean }>>()

// Effect-returning handler: the success of the Effect.
const effectful = effectRoute.get("/count").handle(() => Effect.succeed({ count: 1 }))
assertType<Equal<OutputOf<typeof effectful>, { count: number }>>()

// A direct Effect, and a plain handler.
const direct = effectRoute.get("/direct").handle(Effect.succeed({ direct: true }))
assertType<Equal<OutputOf<typeof direct>, { direct: boolean }>>()
const plain = effectRoute.get("/plain").handle(() => ({ plain: "yes" }))
assertType<Equal<OutputOf<typeof plain>, { plain: string }>>()

// `.fails()` adds a typed response per class, and survives the builder methods after it.
const failing = effectRoute
  .get("/reports/:id")
  .fails(UserNotFound, Forbidden)
  .meta({ summary: "Report" })
  .timeout(1000)
  .handle(function* ({ params }) {
    if (params.id === "missing") return yield* new UserNotFound({ id: params.id })
    return ok({ id: params.id })
  })
type FailingOutput = OutputOf<typeof failing>
type Failure<Status extends number> = Extract<
  FailingOutput,
  { readonly __bunny?: { readonly status: Status } }
>
assertType<
  Equal<NonNullable<Failure<404>["__bunny"]>["body"], HttpErrorBody<404, "user_not_found">>
>()
assertType<Equal<NonNullable<Failure<403>["__bunny"]>["body"], HttpErrorBody<403, string>>>()
assertType<Equal<NonNullable<Failure<200>["__bunny"]>["body"], { id: string }>>()
