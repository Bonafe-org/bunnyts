/**
 * Compile-time assertions for the Effect client. Checked by `bun check`, never run:
 * `*.test.ts` files are excluded from the typecheck, so type claims live here.
 */
import type { RouteTable, Transport } from "@bunnyts/client"
import { created, notFound, ok, route } from "@bunnyts/core"
import { Effect } from "effect"
import type { ApiError, TransportError } from "../index.ts"
import { createEffectClient } from "../index.ts"

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
declare function assertType<_Holds extends true>(): void

const router = {
  health: route.get("/health").handle(() => ok({ up: true })),
  users: {
    get: route.get("/users/:id").handle(({ params }) => {
      if (params.id === "missing") return notFound({ code: "user_not_found", id: params.id })
      return ok({ id: params.id, createdAt: new Date(0) })
    }),
    create: route.post("/users").handle(() => created({ id: "u1" })),
  },
}

declare const transport: Transport
declare const table: RouteTable<typeof router>
const api = createEffectClient<typeof router>(transport, table)

// Success comes from the handler's 2xx responses, as JSON.
const getUser = api.users.get({ params: { id: "u_1" } })
assertType<Equal<Effect.Success<typeof getUser>, { id: string; createdAt: string }>>()

// The error channel is always ApiError | TransportError, carrying what the handler declares.
type GetUserError = Effect.Error<typeof getUser>
assertType<
  Equal<
    GetUserError,
    ApiError<{ readonly status: 404; readonly body: { code: string; id: string } }> | TransportError
  >
>()

// `is` narrows the body to the declared one, and only accepts declared statuses.
void getUser.pipe(
  Effect.catchTag("ApiError", (error) => {
    if (error.is(404)) {
      assertType<Equal<typeof error.body, { code: string; id: string }>>()
      return Effect.succeed(error.body.code)
    }
    assertType<Equal<typeof error.body, unknown>>()
    // @ts-expect-error 409 is not a status this handler declares
    void error.is(409)
    return Effect.fail(error)
  }),
)

// A route that declares no failure still fails with a plain ApiError.
const health = api.health()
assertType<Equal<Effect.Error<typeof health>, ApiError | TransportError>>()
assertType<Equal<Effect.Success<typeof health>, { up: boolean }>>()

// Inputs are the typed client's, without `signal`.
// @ts-expect-error params.id is required
void api.users.get()
// @ts-expect-error interruption cancels the request, so there is no signal to pass
void api.users.get({ params: { id: "u_1" }, signal: new AbortController().signal })
void api.users.create()
