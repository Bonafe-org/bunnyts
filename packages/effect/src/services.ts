/** Request-scoped and server-scoped Effect services provided by `@bunnyts/effect`. */

import type { AppContext, InternalHandlerCtx } from "@bunnyts/core"
import type { Server } from "bun"
import { Context } from "effect"

/** Service identifier for the active Web `Request`. */
export interface BunnyRequest {
  readonly _tag: "@bunnyts/effect/BunnyRequest"
}

/** The active Web `Request` for the current HTTP invocation. */
export const BunnyRequest: Context.Service<BunnyRequest, Request> = Context.Service<
  BunnyRequest,
  Request
>("@bunnyts/effect/BunnyRequest")

/** Service identifier for BunnyTS's decorated / derived `AppContext`. */
export interface BunnyContext {
  readonly _tag: "@bunnyts/effect/BunnyContext"
}

/** BunnyTS's decorated / derived `AppContext` for the current request. */
export const BunnyContext: Context.Service<BunnyContext, AppContext> = Context.Service<
  BunnyContext,
  AppContext
>("@bunnyts/effect/BunnyContext")

/** Service identifier for the full BunnyTS handler context. */
export interface BunnyHandlerContext {
  readonly _tag: "@bunnyts/effect/BunnyHandlerContext"
}

/** The full BunnyTS handler context (`req`, `url`, `params`, `query`, `body`, `headers`, `cookies`, `ctx`). */
export const BunnyHandlerContext: Context.Service<BunnyHandlerContext, InternalHandlerCtx> =
  Context.Service<BunnyHandlerContext, InternalHandlerCtx>("@bunnyts/effect/BunnyHandlerContext")

/** Service identifier for the live `Bun.Server` managed by `serverLayer(...)`. */
export interface BunnyServer {
  readonly _tag: "@bunnyts/effect/BunnyServer"
}

/** Effect `Context.Service` tag exposing the running `Bun.Server` inside `serverLayer(...)`. */
export const BunnyServer: Context.Service<BunnyServer, Server<unknown> | undefined> =
  Context.Service<BunnyServer, Server<unknown> | undefined>("@bunnyts/effect/BunnyServer")

/** Union of built-in request-scoped services automatically provided per request. */
export type BunnyRequestServices = BunnyRequest | BunnyContext | BunnyHandlerContext
