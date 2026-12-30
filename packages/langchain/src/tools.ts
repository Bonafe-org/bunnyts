/** An app's routes as LangChain tools, called with the credentials of the request being served. */

import { AsyncLocalStorage } from "node:async_hooks"
import {
  type HttpMethod,
  type ManifestConfig,
  type RouteSource,
  clientIp,
  invoke,
  toMCPManifest,
} from "@bunnyts/core"
import { type StructuredToolInterface, tool } from "@langchain/core/tools"

let storage: AsyncLocalStorage<Request> | null = null

function getStorage(): AsyncLocalStorage<Request> {
  storage ??= new AsyncLocalStorage<Request>()
  return storage
}

/** Runs `fn` so that the tools from `routeTools()` it reaches act for `req`. `agentRoutes` does this. */
export function runWithRequest<T>(req: Request, fn: () => T): T {
  return getStorage().run(req, fn)
}

/** The caller's credentials, and nothing else of what they sent. */
const FORWARDED = ["authorization", "cookie"] as const

export interface RouteToolsOptions extends ManifestConfig {
  /** Tools to offer, by name. Default: every route with `meta.mcp`. */
  readonly only?: readonly string[]
}

/**
 * One LangChain tool per route that has `meta.mcp`, named and described as in the MCP manifest:
 *
 * ```ts
 * const agent = createAgent({ model, tools: routeTools(api) })
 * ```
 *
 * A tool call goes through the app like a request, so validation, auth, and rate limits apply.
 * Inside `agentRoutes`, it carries the `authorization` and `cookie` headers and the address of
 * the request being served: the agent can do what that caller can, and no more. Outside a
 * request it carries no credentials.
 */
export function routeTools(
  app: RouteSource & Parameters<typeof invoke>[0],
  options: RouteToolsOptions = {},
): StructuredToolInterface[] {
  const { only, ...manifestConfig } = options
  const offered = toMCPManifest(app, manifestConfig).tools.filter(
    (entry) => only === undefined || only.includes(entry.name),
  )
  return offered.map((entry) =>
    tool(
      async (args: unknown) => {
        const input = (typeof args === "object" && args !== null ? args : {}) as {
          params?: Record<string, string>
          query?: Record<string, unknown>
          body?: unknown
        }
        const req = getStorage().getStore()
        const headers: Record<string, string> = {}
        for (const name of FORWARDED) {
          const value = req?.headers.get(name)
          if (value) headers[name] = value
        }
        const ip = req && clientIp(req)
        const result = await invoke(app, {
          method: entry.method as HttpMethod,
          path: entry.path,
          params: input.params ?? {},
          headers,
          ...(ip && { clientIp: ip }),
          ...(input.query && { query: input.query }),
          ...(input.body !== undefined && { body: input.body }),
        })
        // The model reads this. A failure is an answer it can act on, not an exception.
        return JSON.stringify(
          result.status >= 400 ? { error: result.status, detail: result.data } : result.data,
        )
      },
      { name: entry.name, description: entry.description, schema: entry.inputSchema },
    ),
  )
}
