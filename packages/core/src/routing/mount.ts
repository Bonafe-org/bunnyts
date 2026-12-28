/**
 * Mounting a Fetch handler (`(req) => Response` or `{ fetch }`) under a prefix: `app.mount()`.
 */

import { type ClientIpOptions, clientIp, setClientIp } from "../http/client-ip.ts"
import type { Middleware } from "../runtime/middleware.ts"
import { decodeSeg } from "../runtime/router.ts"
import type { HttpMethod, RouteMeta } from "../types.ts"
import type { HandlerCtx } from "./route.ts"

/** The methods `.all()` and `.mount()` register. */
export const ALL_HTTP_METHODS: readonly HttpMethod[] = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
]

type FetchHandler = (req: Request) => Response | Promise<Response>

/** A Fetch function, or an object with one (Hono, Better Auth, GraphQL Yoga, another BunnyTS app). */
export type MountHandler = FetchHandler | { readonly fetch: FetchHandler }

export interface MountOptions {
  /** Remove the mount prefix from the path the handler sees. Default: `true`. */
  readonly stripPrefix?: boolean
  /** Middleware that runs before the mounted handler, after the app's own. */
  readonly use?: readonly Middleware[]
  /** Route metadata, merged over `{ internal: true }`. */
  readonly meta?: RouteMeta
  /** Largest request body in bytes. Default: `security.bodyLimitBytes`. */
  readonly bodyLimitBytes?: number
  /** Time limit for the handler in ms. Default: `security.requestTimeoutMs`. */
  readonly timeoutMs?: number
  /** How to find the caller's address behind a proxy, for the `X-Forwarded-For` the handler receives. */
  readonly clientIp?: ClientIpOptions
  /**
   * Pass the client's `X-Forwarded-For`, `X-Real-IP` and `Forwarded` headers through unchanged.
   * Risk: a mounted handler that rate limits or logs by them takes any address the client writes.
   * Default: `false`, where `X-Forwarded-For` carries the address `clientIp()` found and the other two are removed.
   */
  readonly trustForwardedHeaders?: boolean
}

/** A static prefix, without its trailing slash (`"/"` stays). Throws on anything else. */
export function normalizeMountPrefix(prefix: string): string {
  if (typeof prefix !== "string" || !prefix.startsWith("/")) {
    throw new Error(
      `bunny: mount() needs a prefix that starts with "/" (got ${JSON.stringify(prefix)}).`,
    )
  }
  if (/[*:?#]/.test(prefix)) {
    throw new Error(
      `bunny: mount() needs a static prefix, without "*", ":", "?" or "#" (got ${JSON.stringify(prefix)}).`,
    )
  }
  const trimmed = prefix.replace(/\/+$/, "")
  return trimmed === "" ? "/" : trimmed
}

/** The handler's `fetch`, called on its own object. */
export function resolveMountFetch(handler: MountHandler): FetchHandler {
  if (typeof handler === "function") return handler
  if (handler !== null && typeof handler === "object" && typeof handler.fetch === "function") {
    return (req) => handler.fetch(req)
  }
  throw new Error(
    "bunny: mount() needs a function `(req) => Response` or an object with `fetch(req)`.",
  )
}

/**
 * The part of `pathname` the wildcard matched, still percent-encoded. The router hands over the
 * decoded text, so this looks for the suffix that decodes to it, wherever the app was mounted.
 * Leading slashes collapse to one: `//host/path` would otherwise read as another origin.
 */
function encodedWildcardPath(pathname: string, decodedWildcard: string): string {
  for (let i = pathname.length - 1; i >= 0; i--) {
    if (pathname.charCodeAt(i) !== 47) continue
    if (decodeSeg(pathname.slice(i + 1)) === decodedWildcard) {
      return pathname.slice(i).replace(/^\/+/, "/")
    }
  }
  return `/${decodedWildcard.split("/").map(encodeURIComponent).join("/")}`.replace(/^\/+/, "/")
}

/** A copy of `req` for the mounted handler: new path if given, forwarding headers it can rely on. */
function forwardedRequest(req: Request, pathname: string | null, opts: MountOptions): Request {
  const trustHeaders = opts.trustForwardedHeaders === true
  if (pathname === null && trustHeaders) return req
  let target: string | URL = req.url
  if (pathname !== null) {
    target = new URL(req.url)
    target.pathname = pathname
  }
  const out = new Request(target, req)
  const socketIp = clientIp(req)
  if (socketIp !== null) setClientIp(out, socketIp)
  if (!trustHeaders) {
    const ip = clientIp(req, opts.clientIp)
    if (ip === null) out.headers.delete("x-forwarded-for")
    else out.headers.set("x-forwarded-for", ip)
    out.headers.delete("x-real-ip")
    out.headers.delete("forwarded")
  }
  return out
}

/** The route handler for the prefix itself (`exact`) or for everything under it. */
export function createMountRouteHandler(
  fetchFn: FetchHandler,
  opts: MountOptions,
  exact: boolean,
): (ctx: HandlerCtx) => Response | Promise<Response> {
  if (opts.stripPrefix === false) return ({ req }) => fetchFn(forwardedRequest(req, null, opts))
  if (exact) return ({ req }) => fetchFn(forwardedRequest(req, "/", opts))
  return ({ req, url, params }) => {
    const wildcard = (params as Record<string, string | undefined>)["*"]
    const path = wildcard === undefined ? "/" : encodedWildcardPath(url.pathname, wildcard)
    return fetchFn(forwardedRequest(req, path, opts))
  }
}
