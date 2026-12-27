/** The JSON that `bunny routes --json` prints. A stable contract: see docs/support-policy.md. */

import type { BunnyApp } from "@bunnyts/core"

/** Raised when a field is removed or changes meaning. Added fields don't raise it. */
export const ROUTE_GRAPH_SCHEMA = 1

export interface RouteGraph {
  readonly $schema: string
  readonly schema: typeof ROUTE_GRAPH_SCHEMA
  /** The app's entry file, relative to where the command ran, with `/` separators. */
  readonly entry: string
  readonly routes: readonly RouteGraphRoute[]
}

export interface RouteGraphRoute {
  readonly method: string
  readonly path: string
  readonly name: string | null
  readonly summary: string | null
  readonly tags: readonly string[]
  readonly version: string | null
  readonly deprecated: boolean
  /** Left out of the OpenAPI document and generated clients. */
  readonly internal: boolean
  /** Offered to agents as an MCP tool. */
  readonly mcp: boolean
  /** Marked `authEndpoint`: a sign-in route, which gets stricter limits. */
  readonly auth: boolean
  /** Which parts of the request a schema checks. */
  readonly validates: readonly ("params" | "query" | "headers" | "body")[]
  /** Statuses with a declared schema, in ascending order. */
  readonly statuses: readonly number[]
  /** Error codes the route declares. */
  readonly errors: readonly string[]
  /** Keys that lead to the route in a typed client, if it came from a router object. */
  readonly client: readonly string[] | null
}

export const ROUTE_GRAPH_URL = "https://bunnyts.bonafe.org/schema/routes.json"

export function routeGraph(app: BunnyApp, entry: string): RouteGraph {
  return {
    $schema: ROUTE_GRAPH_URL,
    schema: ROUTE_GRAPH_SCHEMA,
    entry: entry.replaceAll("\\", "/"),
    routes: app.routeList.map((route) => ({
      method: route.method,
      path: route.path,
      name: route.meta.name ?? null,
      summary: route.meta.summary ?? null,
      tags: route.meta.tags ?? [],
      version: route.meta.version ?? null,
      deprecated: Boolean(route.meta.deprecated),
      internal: Boolean(route.meta.internal),
      mcp: Boolean(route.meta.mcp),
      auth: Boolean(route.meta.authEndpoint),
      validates: (["params", "query", "headers", "body"] as const).filter((part) => route[part]),
      statuses: Object.keys({ ...route.responses, ...route.throws })
        .map(Number)
        .sort((a, b) => a - b),
      errors: Object.keys(route.errors ?? {}),
      client: route.clientPath ?? null,
    })),
  }
}
