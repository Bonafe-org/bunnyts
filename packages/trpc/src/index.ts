/**
 * @bunnyts/trpc — two-way bridge.
 *
 *  - `trpcHandler(router)` — call a tRPC router's procedures from a BunnyTS route.
 *  - `trpcToBunny(router)` — convert a tRPC router to an array of BunnyTS routes.
 *
 * The bridge is structurally typed so @bunnyts/trpc loads without @trpc/server
 * installed. Users pass their real router and we narrow at the call site.
 */

export { sharedCtxMiddleware, trpcHandler } from "./bridge.ts"
export { trpcToBunny } from "./to-bunny.ts"
export type { TrpcBridgeOptions, TrpcRouterLike, TrpcToBunnyOptions } from "./types.ts"
