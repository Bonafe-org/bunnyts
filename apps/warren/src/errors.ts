/** The only error type whose message is allowed to reach a client. */
export class WarrenError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = "WarrenError"
    this.status = status
    this.code = code
  }
}
