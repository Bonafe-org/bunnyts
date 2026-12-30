/**
 * @bunnyts/client — typed RPC client + codegen for BunnyTS apps.
 *
 * Runtime:  createClient(transport) gives a `.call({ method, path, ... })` primitive.
 * Inferred: createTypedClient<typeof router>(transport, routes) types every call from the
 *           router, with no codegen; `.safe()` on a method returns its failures as typed values.
 * Typed:    `bunny client <out>` emits `client.js` + `client.d.ts` from the
 *           running app's `toClientManifest()` (`@bunnyts/client/codegen`).
 * TanStack: `@bunnyts/client/tanstack-query` ships queryOptions / mutationOptions.
 *
 * Nothing here imports `@bunnyts/core`, so this entry builds into a package any runtime can install.
 */

export { authTransport } from "./auth.ts"
export type { AuthTransportConfig } from "./auth.ts"
export {
  applyPathParams,
  createClient,
  extractError,
  requestUrl,
  routerToClient,
} from "./client.ts"
export type { ClientCallInput, ClientContract, ClientLeaf, ClientTree } from "./client.ts"
export { ClientError } from "./failure.ts"
export type { DeclaredFailure } from "./failure.ts"
export { subscribe } from "./sse.ts"
export type { SubscribeOptions } from "./sse.ts"
export { createTypedClient, mapRouteTree, toRouteTable, toTransportRequest } from "./typed.ts"
export type {
  ClientFailure,
  ClientInput,
  ClientOutput,
  Jsonify,
  RouteAddress,
  RouteCallInput,
  RouteTable,
  RouteTypes,
  TypedClient,
  TypedClientMethod,
} from "./typed.ts"
export { fetchTransport } from "./transport.ts"
export type { FetchTransportConfig } from "./transport.ts"
export type {
  BunnyRpcError,
  Result,
  Transport,
  TransportRequest,
  TransportResponse,
} from "./types.ts"
