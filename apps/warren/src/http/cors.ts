/** Cross-origin access for browser clients, for an explicit list of origins only (ADR 0025). */
const ALLOWED_METHODS = "GET, POST, PUT"
/** What a browser client sends: the token, a JSON body, and its own correlation id. */
const ALLOWED_HEADERS = "authorization, content-type, x-correlation-id"
/** Readable by the page besides the body. */
const EXPOSED_HEADERS = "retry-after, x-correlation-id"
const PREFLIGHT_MAX_AGE_SECONDS = "600"

export interface Cors {
  /** The answer to a preflight from a listed origin, or null when the request is not one. */
  preflight(req: Request): Response | null
  /** Marks a response as readable by the listed origin that asked. */
  apply(req: Request, res: Response): Response
}

function addVary(headers: Headers): void {
  const vary = headers.get("vary")
  if (vary === null) headers.set("vary", "Origin")
  else if (!/\borigin\b/i.test(vary)) headers.set("vary", `${vary}, Origin`)
}

/** With no origins this changes nothing: no header is added and no preflight answered. */
export function createCors(origins: readonly string[]): Cors {
  const listed = new Set(origins)

  function listedOrigin(req: Request): string | null {
    const origin = req.headers.get("origin")
    return origin !== null && listed.has(origin) ? origin : null
  }

  return {
    preflight(req) {
      if (req.method !== "OPTIONS") return null
      if (req.headers.get("access-control-request-method") === null) return null
      const origin = listedOrigin(req)
      if (origin === null) return null
      // The same answer for every path, so a preflight says nothing about which exist.
      const headers = new Headers({
        "access-control-allow-origin": origin,
        "access-control-allow-methods": ALLOWED_METHODS,
        "access-control-allow-headers": ALLOWED_HEADERS,
        "access-control-max-age": PREFLIGHT_MAX_AGE_SECONDS,
        "cache-control": "no-store",
        vary: "Origin",
      })
      // A public page reaching a private address asks for this as well.
      if (req.headers.get("access-control-request-private-network") === "true") {
        headers.set("access-control-allow-private-network", "true")
      }
      return new Response(null, { status: 204, headers })
    },

    apply(req, res) {
      if (listed.size === 0) return res
      // The answer depends on who asked, also when the answer is no header at all.
      addVary(res.headers)
      const origin = listedOrigin(req)
      if (origin === null) return res
      res.headers.set("access-control-allow-origin", origin)
      res.headers.set("access-control-expose-headers", EXPOSED_HEADERS)
      return res
    },
  }
}
