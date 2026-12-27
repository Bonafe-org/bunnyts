/** The only error type whose message is allowed to reach a client. */
export class WarrenError extends Error {
  readonly status: number
  readonly code: string

  /** Sent as `Retry-After` when set. */
  readonly retryAfterSeconds: number | undefined

  constructor(status: number, code: string, message: string, retryAfterSeconds?: number) {
    super(message)
    this.name = "WarrenError"
    this.status = status
    this.code = code
    this.retryAfterSeconds = retryAfterSeconds
  }
}
