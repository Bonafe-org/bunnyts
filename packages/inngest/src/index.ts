/**
 * @bunnyts/inngest — serves durable Inngest functions on BunnyTS.
 *
 *   new Bunny().use(inngest({ client, functions: [sendWelcome] }))
 *
 * Registers `GET`, `POST`, and `PUT` on `/api/inngest` (or `path`), keeping the raw request
 * body intact for Inngest's own signature verification and running inside BunnyTS's middleware
 * and security-header chain.
 */

import { Bunny } from "@bunnyts/core"
import { serve } from "inngest/bun"

type InngestServeOptions = Parameters<typeof serve>[0]

export interface InngestConfig extends Omit<InngestServeOptions, "servePath"> {
  /** Route path exposed to Inngest. Default: `"/api/inngest"`. */
  readonly path?: string
  /** Maximum request payload in bytes. Default: 4 MiB. */
  readonly maxBytes?: number
}

const DEFAULT_PATH = "/api/inngest"
const DEFAULT_MAX_BYTES = 4 * 1024 * 1024

/**
 * Mount an Inngest HTTP endpoint (`GET`, `POST`, `PUT`) on your BunnyTS app.
 *
 * Pass the returned sub-app to `.use()`. Inngest verifies request signatures using
 * the `signingKey` configured on your `Inngest` client (or `INNGEST_SIGNING_KEY`).
 */
export function inngest(config: InngestConfig): Bunny {
  const { path = DEFAULT_PATH, maxBytes = DEFAULT_MAX_BYTES, ...serveOptions } = config

  if (!path.startsWith("/")) {
    throw new TypeError(
      `inngest: \`path\` must start with "/" (got "${path}"). Fix: pass a path like "/api/inngest".`,
    )
  }

  const handler = serve({
    ...serveOptions,
    servePath: path,
  })

  const meta = { internal: true }
  const handle = ({ req }: { readonly req: Request }): Promise<Response> => {
    // `inngest/bun` builds `new URL(req.url, "https://" + (req.headers.get("host") || ""))`,
    // which throws when `app.fetch()` is called without an explicit `Host` header.
    if (req.headers.has("host")) return handler(req)
    const headers = new Headers(req.headers)
    headers.set("host", new URL(req.url).host)
    return handler(new Request(req, { headers }))
  }

  return new Bunny()
    .get(path, { meta }, handle)
    .post(path, { meta, rawBody: true, bodyLimitBytes: maxBytes }, handle)
    .put(path, { meta, rawBody: true, bodyLimitBytes: maxBytes }, handle)
}
