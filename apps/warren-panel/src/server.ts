/** Serves the built page on this machine only, with headers that keep it to itself. */
import { readdir } from "node:fs/promises"
import { join } from "node:path"
import { warrenBaseUrl } from "./client.ts"

export const DEFAULT_PANEL_PORT = 2999
/** Never a network address: the page handles a person's token. */
const PANEL_HOST = "127.0.0.1"

const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  map: "application/json; charset=utf-8",
  svg: "image/svg+xml",
  woff2: "font/woff2",
}

/** Where the page asks which Warrens it was started for. */
export const CONFIG_PATH = "/config.json"

export interface PanelConfig {
  readonly warrenUrls: readonly string[]
}

export interface PanelServerOptions {
  /** Folder with the built page. */
  readonly directory: string
  readonly port?: number
  /** Warren addresses the page may call. Anything else is blocked by the browser. */
  readonly warrenUrls: readonly string[]
}

export interface PanelServer extends AsyncDisposable {
  readonly url: string
}

/**
 * The page may load its own files and call the listed Warrens, nothing else: no inline
 * or remote script, no frames, no forms posting away. Inline styles are allowed because
 * the components position overlays with them and add a style element of their own; a
 * style cannot run code or call anything, since images and fonts are limited as well.
 */
export function contentSecurityPolicy(warrenUrls: readonly string[]): string {
  const origins = warrenUrls.map((value) => {
    const base = warrenBaseUrl(value)
    if ("problem" in base) throw new Error(`Warren address ${base.problem}`)
    return new URL(base.url).origin
  })
  return [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    // Pictures of GitHub accounts, and nothing else from anywhere else.
    "img-src 'self' data: https://avatars.githubusercontent.com",
    `connect-src 'self' ${origins.join(" ")}`,
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ")
}

export async function startPanelServer(o: PanelServerOptions): Promise<PanelServer> {
  const policy = contentSecurityPolicy(o.warrenUrls)
  // Only what the build wrote can be asked for, by exact name: no path is ever joined
  // from a request.
  const files = new Map<string, string>()
  for (const name of await readdir(o.directory)) files.set(`/${name}`, join(o.directory, name))
  if (!files.has("/index.html")) throw new Error("no built page: run the build first")

  const config = JSON.stringify({ warrenUrls: o.warrenUrls } satisfies PanelConfig)

  const server = Bun.serve({
    hostname: PANEL_HOST,
    port: o.port ?? DEFAULT_PANEL_PORT,
    async fetch(req) {
      const headers = new Headers({
        "content-security-policy": policy,
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer",
        "cross-origin-opener-policy": "same-origin",
        "cache-control": "no-store",
      })
      if (req.method !== "GET" && req.method !== "HEAD") {
        return new Response("method not allowed", { status: 405, headers })
      }
      const pathname = new URL(req.url).pathname
      if (pathname === CONFIG_PATH) {
        headers.set("content-type", "application/json; charset=utf-8")
        return new Response(req.method === "HEAD" ? null : config, { headers })
      }
      const path = files.get(pathname === "/" ? "/index.html" : pathname)
      if (path === undefined) return new Response("not found", { status: 404, headers })
      headers.set(
        "content-type",
        TYPES[path.slice(path.lastIndexOf(".") + 1)] ?? "application/octet-stream",
      )
      return new Response(req.method === "HEAD" ? null : Bun.file(path), { headers })
    },
  })
  return {
    url: `http://${PANEL_HOST}:${server.port}`,
    async [Symbol.asyncDispose]() {
      await server.stop(true)
    },
  }
}
