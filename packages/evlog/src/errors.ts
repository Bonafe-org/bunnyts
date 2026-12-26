/**
 * Bridges `EvlogError` instances to `BunnyError` wire responses without exposing `internal` data.
 */

import { BunnyError } from "@bunnyts/core"
import type { EvlogError } from "evlog"

export function evlogErrorToBunnyError(err: EvlogError): BunnyError {
  let details: Record<string, unknown> | undefined
  if (err.data !== undefined) {
    // `EvlogError.data` merges `{ code, why, fix, link, ...custom }` — strip
    // fields BunnyError already projects at the top level of the error payload.
    for (const [k, v] of Object.entries(err.data)) {
      if (k === "code" || k === "why" || k === "fix" || k === "link") continue
      details ??= {}
      details[k] = v
    }
  }
  return new BunnyError({
    status: err.status,
    ...(err.code !== undefined && { code: err.code }),
    message: err.message,
    ...(err.why !== undefined && { why: err.why }),
    ...(err.fix !== undefined && { fix: err.fix }),
    ...(err.link !== undefined && { links: [err.link] }),
    ...(details !== undefined && { details }),
    cause: err,
  })
}
