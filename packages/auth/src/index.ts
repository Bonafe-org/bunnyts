/**
 * @bunnyts/auth — the session on `ctx.auth` and the guard for private routes.
 *
 * Providers such as `@bunnyts/better-auth` and `@bunnyts/clerk` build on it, so routes read
 * the session the same way whichever one you use. For your own provider, pass
 * `authContext()` a function that finds the session.
 */

import {
  type AppContext,
  BUNNY_PLUGIN_EXTEND,
  type Bunny,
  BunnyError,
  type Middleware,
  tagMiddleware,
} from "@bunnyts/core"

export interface AuthSource<S extends object> {
  /** Identifies the provider, so an app and the apps mounted in it share one lookup. */
  readonly key: object
  /**
   * The options that decide who counts as signed in, such as the allowed origins. Two sources share
   * a lookup only when these match too, item by item, so a strict app never reuses a looser answer.
   */
  readonly policy?: readonly unknown[]
  /** Find the session, or return `null` when signed out. The request's body may be used up. */
  readonly lookup: (req: Request) => S | null | undefined | Promise<S | null | undefined>
}

/** Adds `ctx.auth` to the app it's passed to with `.use()`. */
export interface AuthExtension<S extends object> {
  <C extends AppContext>(app: Bunny<C>): Bunny<C & { readonly auth: RequestAuth<S> }>
  readonly [BUNNY_PLUGIN_EXTEND]: true
}

/** One request's session, as `ctx.auth`. Looked up when first asked for, and once at most. */
export class RequestAuth<S extends object = object> {
  readonly #source: AuthSource<S>
  readonly #req: Request
  #lookup: Promise<S | null> | undefined
  #current: S | null = null

  constructor(source: AuthSource<S>, req: Request) {
    this.#source = source
    this.#req = req
  }

  /** The session if it was already looked up, without looking it up. For logs and error reports. */
  get current(): S | null {
    return this.#current
  }

  /** The session, or `null` when signed out. */
  session(): Promise<S | null> {
    this.#lookup ??= this.#load()
    return this.#lookup
  }

  /** The session. Responds with `401` when signed out. */
  async require(): Promise<S> {
    const session = await this.session()
    if (session === null) {
      throw new BunnyError({
        status: 401,
        code: "unauthenticated",
        message: "Sign in to continue.",
      })
    }
    return session
  }

  /** Whether this session was found by the same provider under the same policy. */
  isFrom(key: object, policy: readonly unknown[] = []): boolean {
    const own = this.#source.policy ?? []
    return (
      this.#source.key === key &&
      own.length === policy.length &&
      own.every((option, i) => Object.is(option, policy[i]))
    )
  }

  async #load(): Promise<S | null> {
    this.#current = (await this.#source.lookup(this.#req)) || null
    return this.#current
  }
}

/** Add `ctx.auth`, backed by `source`. */
export function authContext<S extends object>(source: AuthSource<S>): AuthExtension<S> {
  return authExtension((app) =>
    app.derive(({ ctx, req }) => {
      const existing = (ctx as { auth?: unknown }).auth
      const shared = existing instanceof RequestAuth && existing.isFrom(source.key, source.policy)
      return { auth: shared ? (existing as RequestAuth<S>) : new RequestAuth(source, req) }
    }),
  )
}

/** Mark a function as an extension, for providers that also add routes. */
export function authExtension<S extends object>(
  apply: <C extends AppContext>(app: Bunny<C>) => Bunny<C & { readonly auth: RequestAuth<S> }>,
): AuthExtension<S> {
  return Object.assign(apply, { [BUNNY_PLUGIN_EXTEND]: true as const })
}

/** Middleware that responds with `401` unless the caller is signed in. */
export function requireSession(): Middleware {
  const mw: Middleware = async ({ ctx, next }) => {
    const auth = (ctx as { auth?: unknown }).auth
    if (!(auth instanceof RequestAuth)) {
      throw new Error(
        "requireSession: `ctx.auth` is missing. Fix: add your auth provider to the app first, such as `.use(betterAuth(auth))`.",
      )
    }
    await auth.require()
    return next()
  }
  return tagMiddleware(mw, "@bunnyts/auth")
}
