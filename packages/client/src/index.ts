/**
 * @bunnyts/client — typed RPC client + codegen for BunnyTS apps.
 *
 * Runtime:  createClient(transport) gives a `.call({ method, path, ... })` primitive.
 * Typed:    `bunny client <out>` emits `client.ts` + `client.d.ts` from the
 *           running app's `toClientManifest()`.
 * TanStack: `@bunnyts/client/tanstack-query` ships queryOptions / mutationOptions.
 *
 * Exports are ergonomic re-exports; see individual files for detail.
 */

export { applyPathParams, createClient, routerToClient } from "./client.ts"
export type { ClientCallInput, ClientContract, ClientLeaf, ClientTree } from "./client.ts"
export { generateClient } from "./codegen.ts"
export type { CodegenOptions } from "./codegen.ts"
export { subscribe } from "./sse.ts"
export type { SubscribeOptions } from "./sse.ts"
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
