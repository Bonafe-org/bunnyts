/**
 * ClientError — a failed answer from the server, with its body typed from what the handler declares.
 */

import { extractError } from "./client.ts"

/** One failure a handler declares: the status it answers with and the body it sends. */
export interface DeclaredFailure {
  readonly status: number
  readonly body: unknown
}

/**
 * The server answered with a status of 400 or above.
 *
 * `status`, `code` and `body` describe any failure. `is(status)` narrows `body` to what the
 * handler declares for that status with a typed response such as `notFound(body)`:
 *
 * ```ts
 * const result = await api.users.get.safe({ params: { id } })
 * if (!result.ok && result.error.is(404)) result.error.body.code // typed from the handler
 * ```
 */
export class ClientError<Declared extends DeclaredFailure = never> extends Error {
  readonly status: number
  /** The error code the server sent, or `"unknown"`. */
  readonly code: string
  /** The response body as the transport decoded it. */
  readonly body: unknown
  readonly why?: string
  readonly fix?: string
  readonly details?: unknown

  constructor(status: number, body: unknown) {
    const { code, message, why, fix, details } = extractError(body, status)
    super(message)
    this.name = "ClientError"
    this.status = status
    this.code = code
    this.body = body
    if (why !== undefined) this.why = why
    if (fix !== undefined) this.fix = fix
    if (details !== undefined) this.details = details
  }

  /** Whether the server answered with `status`, one of the statuses the handler declares. */
  is<Status extends Declared["status"]>(
    status: Status,
  ): this is this & {
    readonly status: Status
    readonly body: Extract<Declared, { readonly status: Status }>["body"]
  } {
    return this.status === status
  }
}
