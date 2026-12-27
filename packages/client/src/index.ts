/**
 * @bunnyts/client — typed RPC client + codegen for BunnyTS apps.
 *
 * Runtime:  createClient(transport) gives a `.call({ method, path, ... })` primitive.
 * Inferred: createTypedClient<typeof router>(transport, routes) types every call from the
 *           router, with no codegen; `.safe()` on a method returns its failures as typed values.
 * Typed:    `bunny client <out>` emits `client.ts` + `client.d.ts` from the
 *           running app's `toClientManifest()`.
 * TanStack: `@bunnyts/client/tanstack-query` ships queryOptions / mutationOptions.
 *
 * Exports are ergonomic re-exports; see individual files for detail.
 */

export {
  applyPathParams,
  createClient,
  extractError,
  requestUrl,
  routerToClient,
} from "./client.ts"
export type { ClientCallInput, ClientContract, ClientLeaf, ClientTree } from "./client.ts"
export { generateClient } from "./codegen.ts"
export type { CodegenOptions } from "./codegen.ts"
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

// Re-export core typing utilities for convenience
export type { InferRouterCtx, InferRouterInputs, InferRouterOutputs } from "@bunnyts/core"
