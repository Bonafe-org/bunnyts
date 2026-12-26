/**
 * Structural tRPC types — we avoid importing @trpc/server so the package
 * loads without the peer installed. Users pass their real router and we
 * type-narrow at the call site.
 */

export interface TrpcRouterLike {
  readonly _def: {
    readonly procedures: Readonly<Record<string, unknown>>
  }
}

export interface TrpcBridgeOptions<Ctx = unknown> {
  /** Build a tRPC context from the BunnyTS AppContext. */
  readonly createContext?: (args: {
    readonly req: Request
    readonly ctx: Ctx
  }) => Promise<unknown> | unknown
  /** Error-bridge hook — called on tRPC error before response. */
  readonly onError?: (args: { readonly path?: string; readonly error: unknown }) => void
}

export interface TrpcToBunnyOptions {
  readonly prefix?: string
  /** Convert a tRPC procedure shape to BunnyTS `meta` (auth, mcp, etc.). */
  readonly mapMeta?: (procName: string, procedure: unknown) => Record<string, unknown>
}
