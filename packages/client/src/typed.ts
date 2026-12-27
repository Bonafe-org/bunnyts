/**
 * createTypedClient — a client whose inputs and results are inferred from `typeof router`, with no codegen.
 *
 * The types come from the server's router through `import type`, so none of the server's code
 * reaches the client bundle. At runtime the client only needs each route's method and path:
 * pass the router itself where the server code is already loaded (tests, server-to-server),
 * or the plain table `toRouteTable(router)` returns everywhere else.
 */

import { createClient, requestUrl } from "./client.ts"
import { ClientError } from "./failure.ts"
import type { DeclaredFailure } from "./failure.ts"
import type { Result, Transport, TransportRequest } from "./types.ts"

/** Where a route lives. All a client needs at runtime. */
export interface RouteAddress {
  readonly method: string
  readonly path: string
}

/** The types `route.*().handle()` records on a route. Matched structurally, so core stays a type-only peer. */
export interface RouteTypes<Params, Query, Body, HeadersT, Output> {
  readonly __bunnyRoute?: {
    readonly params: Params
    readonly query: Query
    readonly body: Body
    readonly headers: HeadersT
    readonly output: Output
  }
}

/** A router tree with every route reduced to its address. JSON-serializable. */
export type RouteTable<R> = {
  readonly [K in keyof R]: R[K] extends RouteAddress ? RouteAddress : RouteTable<R[K]>
}

/** What `JSON.parse(JSON.stringify(value))` gives back: dates become strings, functions disappear. */
export type Jsonify<T> = unknown extends T
  ? unknown
  : T extends string | number | boolean | null | undefined
    ? T
    : T extends { toJSON(): infer Json }
      ? Jsonify<Json>
      : T extends bigint | symbol | ((...args: never[]) => unknown)
        ? never
        : T extends readonly unknown[]
          ? { [K in keyof T]: Jsonify<T[K]> }
          : T extends object
            ? { [K in keyof T as [Jsonify<T[K]>] extends [never] ? never : K]: Jsonify<T[K]> }
            : never

/** `ok()`, `created()` and friends record their status and body on the `Response` they return. */
interface StatusAndBody<Status, Body> {
  readonly __bunny?: { readonly status: Status; readonly body: Body }
}

type SuccessBody<Status, Body> = unknown extends Status
  ? unknown
  : `${Status & number}` extends `2${string}`
    ? Jsonify<Body>
    : never

/**
 * What a call resolves to. Typed responses contribute the body of their 2xx statuses, since
 * any other status rejects. A bare `Response`, a stream or a file can't be typed: `unknown`.
 */
export type ClientOutput<Output> =
  Awaited<Output> extends infer Resolved
    ? Resolved extends Response
      ? Resolved extends StatusAndBody<infer Status, infer Body>
        ? SuccessBody<Status, Body>
        : unknown
      : Resolved extends ReadableStream | Blob
        ? unknown
        : Jsonify<Resolved>
    : never

/**
 * The failures a handler declares by returning typed non-2xx responses such as `notFound(body)`:
 * a union of `{ status, body }`, `never` when it declares none. Any route can still fail with
 * a status it does not declare (validation, auth, a crash).
 */
export type ClientFailure<Output> =
  Awaited<Output> extends infer Resolved
    ? Resolved extends Response
      ? Resolved extends StatusAndBody<infer Status, infer Body>
        ? unknown extends Status
          ? never
          : `${Status & number}` extends `2${string}`
            ? never
            : { readonly status: Status & number; readonly body: Jsonify<Body> }
        : never
      : never
    : never

/** A path value is sent as text, so a number works wherever the route takes any string. */
type PathValues<Params> = unknown extends Params
  ? unknown
  : { readonly [K in keyof Params]: string extends Params[K] ? string | number : Params[K] }

/** A route without a schema for a part accepts anything there; one whose part can be empty makes it optional. */
type InputPart<Key extends string, Declared, Fallback> = unknown extends Declared
  ? { readonly [K in Key]?: Fallback }
  : {} extends Declared
    ? { readonly [K in Key]?: Declared }
    : { readonly [K in Key]: Declared }

/** The single argument of a client method. */
export type ClientInput<Params, Query, Body, HeadersT> = InputPart<
  "params",
  PathValues<Params>,
  Readonly<Record<string, string | number>>
> &
  InputPart<"query", Query, Readonly<Record<string, unknown>>> &
  InputPart<"body", Body, unknown> &
  InputPart<
    "headers",
    HeadersT & { readonly [name: string]: string | undefined },
    Readonly<Record<string, string | undefined>>
  > & { readonly signal?: AbortSignal }

/** A route as a function. `method` and `path` identify it, for example in TanStack Query keys. */
export interface TypedClientMethod<
  Input,
  Output,
  Declared extends DeclaredFailure = never,
> extends RouteAddress {
  (...args: {} extends Input ? [input?: Input] : [input: Input]): Promise<Output>
  /**
   * The same call, resolving to the server's failure where the plain call rejects with it.
   * `error.is(status)` narrows the body to what the handler declares. A request that gets
   * no answer (the network failed, the call was aborted) still rejects.
   */
  readonly safe: (
    ...args: {} extends Input ? [input?: Input] : [input: Input]
  ) => Promise<Result<Output, ClientError<Declared>>>
}

/** The router tree with every route replaced by a typed method. */
export type TypedClient<R> = {
  readonly [K in keyof R]: R[K] extends RouteAddress
    ? R[K] extends RouteTypes<infer Params, infer Query, infer Body, infer HeadersT, infer Output>
      ? TypedClientMethod<
          ClientInput<Params, Query, Body, HeadersT>,
          ClientOutput<Output>,
          ClientFailure<Output>
        >
      : never
    : TypedClient<R[K]>
}

/** A call's input before any route-specific typing: what every client method accepts at runtime. */
export interface RouteCallInput {
  readonly params?: Readonly<Record<string, string | number>>
  readonly query?: Readonly<Record<string, unknown>>
  readonly body?: unknown
  readonly headers?: Readonly<Record<string, string | undefined>>
  readonly signal?: AbortSignal
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function isRouteAddress(value: unknown): value is RouteAddress {
  return isRecord(value) && typeof value.method === "string" && typeof value.path === "string"
}

/** Routes marked `meta({ internal: true })` stay out of everything that describes the API to a client. */
function isInternal(route: RouteAddress): boolean {
  const meta: unknown = (route as { readonly meta?: unknown }).meta
  return isRecord(meta) && meta.internal === true
}

/**
 * Copy a router tree or route table, giving each route to `leaf` and dropping the ones it
 * returns `undefined` for. The building block for a client with its own method shape.
 */
export function mapRouteTree(node: unknown, leaf: (route: RouteAddress) => unknown): unknown {
  if (isRouteAddress(node)) return leaf(node)
  if (!isRecord(node)) return undefined
  // No prototype: a table parsed from JSON may carry a `__proto__` key.
  const out: Record<string, unknown> = Object.create(null)
  for (const [key, child] of Object.entries(node)) {
    const mapped = mapRouteTree(child, leaf)
    if (mapped !== undefined) out[key] = mapped
  }
  return out
}

/**
 * Reduce a router to the method and path of each route, so a browser bundle can build the
 * client without importing the server. Internal routes are left out.
 *
 * ```ts
 * await Bun.write("src/routes.json", JSON.stringify(toRouteTable(router)))
 * ```
 */
export function toRouteTable<R>(router: R): RouteTable<R> {
  return mapRouteTree(router, (route) =>
    isInternal(route) ? undefined : { method: route.method, path: route.path },
  ) as RouteTable<R>
}

function definedHeaders(
  headers: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [name, value] of Object.entries(headers)) {
    if (value !== undefined) out[name] = value
  }
  return out
}

/** The parts of a call that are present, with headers set to `undefined` dropped. */
function presentParts(input: RouteCallInput): {
  params?: Record<string, string | number>
  query?: Record<string, unknown>
  body?: unknown
  headers?: Record<string, string>
  signal?: AbortSignal
} {
  return {
    ...(input.params && { params: { ...input.params } }),
    ...(input.query && { query: { ...input.query } }),
    ...(input.body !== undefined && { body: input.body }),
    ...(input.headers && { headers: definedHeaders(input.headers) }),
    ...(input.signal && { signal: input.signal }),
  }
}

/**
 * The transport request for one call of a route. The building block for a client with its own
 * way of running requests, such as `@bunnyts/client-effect`.
 */
export function toTransportRequest(
  route: RouteAddress,
  input: RouteCallInput = {},
): TransportRequest {
  const { params, query, ...rest } = presentParts(input)
  return { method: route.method, url: requestUrl(route.path, params, query), ...rest }
}

/**
 * Build a client typed from a router.
 *
 * ```ts
 * import type { router } from "../server/router.ts"
 * import routes from "./routes.json"
 *
 * const api = createTypedClient<typeof router>(fetchTransport({ baseUrl }), routes)
 * const user = await api.users.get({ params: { id: "u_1" } }) // typed from the handler
 * ```
 *
 * `routes` is the router itself or its `toRouteTable()`. A failed request rejects with the
 * server's `{ status, code, message }`, as `createClient().call()` does; `api.users.get.safe()`
 * resolves to it instead, with the body typed from the handler.
 */
export function createTypedClient<R>(
  transport: Transport,
  routes: R | RouteTable<R>,
): TypedClient<R> {
  const client = createClient(transport)
  return mapRouteTree(routes, ({ method, path }) => {
    const call = (input: RouteCallInput = {}): Promise<unknown> =>
      client.call({ method, path, ...presentParts(input) })
    const safe = async (input: RouteCallInput = {}): Promise<Result<unknown, ClientError>> => {
      const response = await transport.request(toTransportRequest({ method, path }, input))
      return response.status >= 400
        ? { ok: false, error: new ClientError(response.status, response.data) }
        : { ok: true, data: response.data }
    }
    return Object.assign(call, { method, path, safe })
  }) as TypedClient<R>
}
