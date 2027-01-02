/** Failures whose message is meant for the person or program that made the request. */

export type AkashaErrorCode =
  "invalid_input" | "not_found" | "unsupported" | "conflict" | "not_approved" | "execution_failed"

export class AkashaError extends Error {
  readonly code: AkashaErrorCode
  constructor(code: AkashaErrorCode, message: string) {
    super(message)
    this.name = "AkashaError"
    this.code = code
  }
}
