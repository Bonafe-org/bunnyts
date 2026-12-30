/**
 * The hand-written part of the Architecture Explorer: the request lifecycle, which no package
 * metadata describes. Every stage names the function that implements it, and
 * `test/architecture.test.ts` fails when that function is renamed or moved, so this file
 * cannot quietly drift from `packages/core`.
 */

export interface LifecycleStage {
  readonly id: string
  readonly title: string
  readonly summary: string
  /** Path from the repository root. */
  readonly source: string
  /** A function, method or hook name that appears in `source`. */
  readonly symbol: string
  /** The guide that explains the stage, when there is one. */
  readonly docs?: string
  /** Stages on the main path run in this order; the others branch off it. */
  readonly path: "main" | "branch"
}

export interface LifecycleEdge {
  readonly from: string
  readonly to: string
  /** What decides that the request takes this edge. */
  readonly label?: string
}

const RUNTIME = "packages/core/src/runtime"

export const LIFECYCLE_STAGES: readonly LifecycleStage[] = [
  {
    id: "native-routes",
    title: "Bun native routes",
    summary:
      "With `.listen()`, routes are compiled into the `Bun.serve({ routes })` map and Bun matches them natively. A path Bun cannot express, a shadowed path, or any `preRoute` plugin sends the request to `fetch` instead.",
    source: `${RUNTIME}/bun-routes.ts`,
    symbol: "buildBunRoutes",
    docs: "/docs/routing",
    path: "branch",
  },
  {
    id: "fetch",
    title: "app.fetch()",
    summary:
      "The entry point for tests, `invoke()`, and every request Bun did not match natively. Plugins boot on the first request; a failed boot answers 503.",
    source: `${RUNTIME}/app.ts`,
    symbol: "handleFetch",
    docs: "/docs/testing",
    path: "main",
  },
  {
    id: "pre-route",
    title: "preRoute hooks",
    summary:
      "Method-override requests are rejected, then plugin `preRoute` hooks run. Any of them can answer and end the request before a route is chosen.",
    source: `${RUNTIME}/app.ts`,
    symbol: "routeRequest",
    docs: "/docs/middleware",
    path: "main",
  },
  {
    id: "match",
    title: "Route match",
    summary:
      "Static paths are an O(1) map lookup; the rest walk a trie with Bun's precedence: static, then mixed segment, then `:param`, then `*`.",
    source: `${RUNTIME}/router.ts`,
    symbol: "findDynamic",
    docs: "/docs/routing",
    path: "main",
  },
  {
    id: "no-route",
    title: "No route",
    summary:
      "`onNotFound` hooks get a chance to answer. Otherwise the response is 404, 405 with an `Allow` header, or 204 for `OPTIONS`.",
    source: `${RUNTIME}/dispatch.ts`,
    symbol: "noRouteResponse",
    docs: "/docs/errors",
    path: "branch",
  },
  {
    id: "fast-path",
    title: "Fast path",
    summary:
      "A route with no input schema, no lifecycle hooks and no `derive` skips `derive`, the hooks and validation and goes straight to its middleware chain and handler. JSON `POST` bodies have their own fast path.",
    source: `${RUNTIME}/app.ts`,
    symbol: "dispatchCore",
    docs: "/docs/benchmarks",
    path: "branch",
  },
  {
    id: "derive",
    title: "derive",
    summary:
      "Per-request context is built: each plugin `derive` adds to a copy of the static context made by `decorate`.",
    source: `${RUNTIME}/dispatch.ts`,
    symbol: "hooks.derive",
    docs: "/docs/middleware",
    path: "main",
  },
  {
    id: "before",
    title: "before hooks",
    summary:
      "Plugin `before` hooks run with the request, the context and the matched route. Throwing here rejects the request before its input is read.",
    source: `${RUNTIME}/dispatch.ts`,
    symbol: "hooks.before",
    docs: "/docs/middleware",
    path: "main",
  },
  {
    id: "validate",
    title: "Validation",
    summary:
      "Params, query, body and headers are parsed against the route's Standard Schema, under the body-size, JSON-depth and prototype-key limits. This runs before middleware, so middleware sees validated input.",
    source: `${RUNTIME}/dispatch.ts`,
    symbol: "runRouteBody",
    docs: "/docs/validation",
    path: "main",
  },
  {
    id: "middleware",
    title: "Middleware chain",
    summary:
      "App middleware, then route middleware, wrap the handler. Each calls `next()` to continue; guards such as auth are ordinary middleware that throw or return early.",
    source: `${RUNTIME}/middleware.ts`,
    symbol: "compileRouteChain",
    docs: "/docs/middleware",
    path: "main",
  },
  {
    id: "handler",
    title: "Handler",
    summary:
      "Your function. Its return value is coerced into a `Response`, and cookies or headers set on the context are applied. A route timeout covers validation, middleware and the handler together.",
    source: `${RUNTIME}/dispatch.ts`,
    symbol: "applyResponseSideEffects",
    docs: "/docs/context",
    path: "main",
  },
  {
    id: "after",
    title: "after hooks",
    summary: "Plugin `after` hooks observe the response with the request, context and route.",
    source: `${RUNTIME}/dispatch.ts`,
    symbol: "hooks.after",
    docs: "/docs/middleware",
    path: "main",
  },
  {
    id: "error",
    title: "Error mapping",
    summary:
      "Anything thrown from `derive` onward reaches `onError` hooks, then becomes a response: a `BunnyError` keeps its status and message, a schema failure is a 400 `validation_failed`, and everything else is a scrubbed 500.",
    source: `${RUNTIME}/dispatch.ts`,
    symbol: "handleErrorSync",
    docs: "/docs/errors",
    path: "branch",
  },
  {
    id: "finalize",
    title: "Security headers",
    summary:
      "The default security headers are applied to the response, with HSTS on HTTPS in the configured environment and the `server` header removed.",
    source: `${RUNTIME}/dispatch.ts`,
    symbol: "finalize",
    docs: "/docs/security",
    path: "main",
  },
  {
    id: "on-response",
    title: "onResponse hooks",
    summary: "The last word: plugin `onResponse` hooks see every response the app sends.",
    source: `${RUNTIME}/plugins.ts`,
    symbol: "applyOnResponse",
    docs: "/docs/middleware",
    path: "main",
  },
]

export const LIFECYCLE_EDGES: readonly LifecycleEdge[] = [
  { from: "native-routes", to: "derive", label: "matched by Bun" },
  { from: "native-routes", to: "fetch", label: "not native" },
  { from: "fetch", to: "pre-route" },
  { from: "pre-route", to: "match" },
  { from: "match", to: "no-route", label: "no match" },
  { from: "match", to: "fast-path", label: "nothing to run first" },
  { from: "match", to: "derive" },
  { from: "fast-path", to: "middleware" },
  { from: "derive", to: "before" },
  { from: "before", to: "validate" },
  { from: "validate", to: "middleware" },
  { from: "middleware", to: "handler" },
  { from: "handler", to: "after" },
  { from: "after", to: "finalize" },
  { from: "validate", to: "error", label: "throws" },
  { from: "handler", to: "error", label: "throws" },
  { from: "error", to: "finalize" },
  { from: "no-route", to: "finalize" },
  { from: "finalize", to: "on-response" },
]

/** Registry components whose source is not under `packages/<name>`. */
export const SOURCE_DIRS: Readonly<Record<string, string>> = {
  "agent-rules": "packages/cli/registry-sources/agent-rules",
}

/**
 * Warren is part of the repository but not of the framework: it imports nothing from
 * `@bunnyts/*`, so the explorer shows it apart from the package graph.
 */
export const STANDALONE_APPS = [
  {
    id: "warren",
    title: "Warren",
    summary: "Coordination layer for humans, agents and machines. Independent of @bunnyts/*.",
    source: "apps/warren",
  },
] as const
