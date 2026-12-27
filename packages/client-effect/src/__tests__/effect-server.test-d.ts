/**
 * Compile-time assertions for the full path: an `effectRoute` server typed into both clients.
 * Checked by `bun check`, never run.
 */
import { createTypedClient } from "@bunnyts/client"
import type { RouteTable, Transport } from "@bunnyts/client"
import { ok } from "@bunnyts/core"
import { TaggedHttpError, effectRoute } from "@bunnyts/effect"
import { Effect } from "effect"
import type { ApiError, TransportError } from "../index.ts"
import { createEffectClient } from "../index.ts"

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
declare function assertType<_Holds extends true>(): void

class UserNotFound extends TaggedHttpError("UserNotFound", {
  status: 404,
  code: "user_not_found",
})<{ readonly id: string }> {}

class Forbidden extends TaggedHttpError("Forbidden", { status: 403, code: "forbidden" }) {}

const router = {
  users: {
    get: effectRoute
      .get("/users/:id")
      .fails(UserNotFound, Forbidden)
      .handle(function* ({ params }) {
        if (params.id === "missing") return yield* new UserNotFound({ id: params.id })
        return ok({ id: params.id, joined: new Date(0) })
      }),
    count: effectRoute.get("/users").handle(() => Effect.succeed({ count: 3 })),
  },
}

declare const transport: Transport
declare const table: RouteTable<typeof router>

// The Effect client: result from the handler, failures from `.fails()`.
const api = createEffectClient<typeof router>(transport, table)
const getUser = api.users.get({ params: { id: "u_1" } })
assertType<Equal<Effect.Success<typeof getUser>, { id: string; joined: string }>>()

void getUser.pipe(
  Effect.catchTag("ApiError", (error) => {
    if (error.is(404)) {
      assertType<Equal<typeof error.body.error.code, "user_not_found">>()
      assertType<Equal<typeof error.body.error.status, 404>>()
      return Effect.succeed(error.body.error.message)
    }
    if (error.is(403)) {
      assertType<Equal<typeof error.body.error.code, "forbidden">>()
    }
    // @ts-expect-error 409 was not declared with .fails()
    void error.is(409)
    return Effect.fail(error)
  }),
)

// A route with no `.fails()` declares nothing, and a plain object result is typed too.
const count = api.users.count()
assertType<Equal<Effect.Success<typeof count>, { count: number }>>()
assertType<Equal<Effect.Error<typeof count>, ApiError | TransportError>>()

// The promise client reads the same result type.
const promises = createTypedClient<typeof router>(transport, table)
assertType<Equal<Awaited<ReturnType<typeof promises.users.get>>, { id: string; joined: string }>>()
