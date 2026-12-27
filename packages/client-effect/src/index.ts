/**
 * @bunnyts/client-effect — a client whose calls are Effects, typed from `typeof router`.
 *
 * Each method returns `Effect<Result, ApiError | TransportError>`: the result and the failures a
 * handler declares come from the router's types, interrupting the Effect aborts the request, and
 * retries, timeouts and concurrency are plain Effect combinators.
 */

import { extractError, mapRouteTree, toTransportRequest } from "@bunnyts/client"
import type {
  ClientFailure,
  ClientInput,
  ClientOutput,
  RouteAddress,
  RouteCallInput,
  RouteTable,
  RouteTypes,
  Transport,
} from "@bunnyts/client"
import { Effect } from "effect"

/** One failure a handler declares: the status it answers with and the body it sends. */
export interface DeclaredFailure {
  readonly status: number
  readonly body: unknown
}

/**
 * The server answered with a status of 400 or above.
 *
 * `status` and `body` describe any failure. `is(status)` narrows `body` to what the handler
 * declares for that status:
 *
 * ```ts
 * Effect.catchTag("ApiError", (error) =>
 *   error.is(404) ? Effect.succeed(error.body.code) : Effect.fail(error),
 * )
 * ```
 */
export class ApiError<Declared extends DeclaredFailure = never> extends Error {
  readonly _tag = "ApiError" as const
  readonly status: number
  /** The response body as the transport decoded it. */
  readonly body: unknown
  /** The error code the server sent, or `"unknown"`. */
  readonly code: string

  constructor(status: number, body: unknown) {
    const { code, message } = extractError(body, status)
    super(message)
    this.name = "ApiError"
    this.status = status
    this.body = body
    this.code = code
  }

  /** Whether the server answered with `status`, one of the statuses the handler declares. */
  is<Status extends Declared["status"]>(
    status: Status,
  ): this is this & {
    readonly status: Status
    readonly body: Extract<Declared, { readonly status: Status }>["body"]
  } {
    return this.status === status
  }
}

/** The request never produced a response: the network failed, or the transport threw. */
export class TransportError extends Error {
  readonly _tag = "TransportError" as const

  constructor(cause: unknown) {
    super("The request did not reach the server.", { cause })
    this.name = "TransportError"
  }
}

/** A route as a function returning an Effect. `method` and `path` identify it. */
export interface EffectClientMethod<
  Input,
  Output,
  Declared extends DeclaredFailure,
> extends RouteAddress {
  (
    ...args: {} extends Input ? [input?: Input] : [input: Input]
  ): Effect.Effect<Output, ApiError<Declared> | TransportError>
}

/** The router tree with every route replaced by a method returning an Effect. */
export type EffectClient<R> = {
  readonly [K in keyof R]: R[K] extends RouteAddress
    ? R[K] extends RouteTypes<infer Params, infer Query, infer Body, infer HeadersT, infer Output>
      ? EffectClientMethod<
          // The Effect's own interruption cancels the request, so there is no `signal` to pass.
          Omit<ClientInput<Params, Query, Body, HeadersT>, "signal">,
          ClientOutput<Output>,
          ClientFailure<Output>
        >
      : never
    : EffectClient<R[K]>
}

/**
 * Build an Effect client typed from a router.
 *
 * ```ts
 * import type { router } from "../server/router.ts"
 * import routes from "./routes.json" // written by toRouteTable(router)
 *
 * const api = createEffectClient<typeof router>(fetchTransport({ baseUrl }), routes)
 *
 * const name = api.users.get({ params: { id: "u_1" } }).pipe(
 *   Effect.map((user) => user.name),
 *   Effect.retry({ times: 2 }),
 * )
 * ```
 *
 * `routes` is the router itself or its `toRouteTable()`, as for `createTypedClient`.
 */
export function createEffectClient<R>(
  transport: Transport,
  routes: R | RouteTable<R>,
): EffectClient<R> {
  return mapRouteTree(routes, (route) => {
    const call = (input: RouteCallInput = {}): Effect.Effect<unknown, ApiError | TransportError> =>
      Effect.flatMap(
        Effect.tryPromise({
          try: (signal) => transport.request(toTransportRequest(route, { ...input, signal })),
          catch: (cause) => new TransportError(cause),
        }),
        (response) =>
          response.status >= 400
            ? Effect.fail(new ApiError(response.status, response.data))
            : Effect.succeed(response.data),
      )
    return Object.assign(call, { method: route.method, path: route.path })
  }) as EffectClient<R>
}
