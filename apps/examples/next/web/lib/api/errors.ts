/** Reads what a failed API call rejects with. */

import type { BunnyRpcError } from "@bunnyts/client"

export function isApiError(error: unknown): error is BunnyRpcError {
  return typeof error === "object" && error !== null && "status" in error && "code" in error
}

/** Text for a form. A server error's own message is not shown to people. */
export function toMessage(error: unknown): string {
  if (isApiError(error) && error.status < 500) return error.message
  return "Something went wrong. Try again."
}
