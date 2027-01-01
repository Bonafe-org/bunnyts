import type { SQL } from "bun"
import { z } from "zod"
import type { Actor } from "../domain/actor.ts"
import { WarrenError } from "../errors.ts"
import { findSecret } from "../secrets.ts"
import type { FailedAuthLimiter } from "./throttle.ts"
import type { Upstream } from "../governor/federation.ts"
import type { GithubVerifier } from "../github.ts"

/** Largest request body accepted, in bytes. Events carry references, not artifacts. */
export const MAX_BODY_BYTES = 256 * 1024
export const MAX_PAGE = 500

export interface AppDeps {
  readonly sql: SQL
  /** Called after an event commits, so the relay can publish without waiting for its tick. */
  readonly onEventAppended?: () => void
  /** Extra readiness probe (the broker). Database readiness is always checked. */
  readonly brokerReady?: () => boolean
  /** Throttles credential guessing. Without it there is no limit (unit tests only). */
  readonly authLimiter?: FailedAuthLimiter
  /** Lets execution credentials read their project's repository index (ADR 0023). */
  readonly executionRepositoryRead?: boolean
  /** Task kinds an execution credential may propose (ADR 0028). None by default. */
  readonly executionProposeKinds?: readonly string[]
  /** The node that owns the budgets of federated projects (ADR 0020). */
  readonly upstream?: Upstream
  /** Called when usage or a closing was queued for the upstream. */
  readonly onUpstreamQueued?: () => void
  /**
   * GitHub identity (ADR 0027). Without it nobody can link an account and none is
   * required. With `required`, people and agents must have linked one before they can
   * do anything else.
   */
  readonly github?: { readonly verify: GithubVerifier; readonly required: boolean }
  /** Worker connections. Without it tasks are stored but nobody is told about them. */
  readonly hub?: {
    dispatch(): Promise<void>
    cancel(workerId: string, leaseId: string): void
    /** Closes the sockets of a worker whose credential was revoked. */
    disconnect?(workerId: string): number
  }
}

export const Uuid = z.uuid()

/** Every response is `no-store`: some carry a token, and none should sit in a cache. */
export function json(
  status: number,
  body: unknown,
  correlationId?: string,
  retryAfterSeconds?: number,
): Response {
  return Response.json(body, {
    status,
    headers: {
      "cache-control": "no-store",
      ...(correlationId !== undefined && { "x-correlation-id": correlationId }),
      ...(retryAfterSeconds !== undefined && { "retry-after": String(retryAfterSeconds) }),
    },
  })
}

export function errorResponse(err: WarrenError, correlationId?: string): Response {
  return json(
    err.status,
    { error: { code: err.code, message: err.message } },
    correlationId,
    err.retryAfterSeconds,
  )
}

/** Stands in for the client address when the listener cannot tell (tests without a socket). */
export const UNKNOWN_ADDRESS = "unknown"

export function uuidParam(value: string | undefined, what: string): string {
  const parsed = Uuid.safeParse(value)
  if (!parsed.success) throw new WarrenError(404, "not_found", `${what} not found`)
  return parsed.data
}

export async function body<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  let raw: unknown
  try {
    const text = await req.text()
    if (Buffer.byteLength(text) > MAX_BODY_BYTES) {
      throw new WarrenError(413, "too_large", "request body too large")
    }
    raw = JSON.parse(text)
  } catch (err) {
    if (err instanceof WarrenError) throw err
    throw new WarrenError(400, "invalid_json", "request body must be JSON")
  }
  // What a request stores can be read later by every member, by consumers and in backups.
  const secret = findSecret(raw)
  if (secret !== null) {
    throw new WarrenError(
      422,
      "secret_detected",
      `a credential was found in: ${secret}. Store a reference to it, not the value`,
    )
  }
  const parsed = schema.safeParse(raw)
  if (!parsed.success) {
    const where = parsed.error.issues.map((i) => i.path.join(".") || "(body)").join(", ")
    throw new WarrenError(422, "invalid_body", `invalid fields: ${where}`)
  }
  return parsed.data
}

export interface Ctx {
  readonly req: Request
  /** Where the request came from, for the limiter of failed guesses. */
  readonly address: string
  readonly url: URL
  readonly actor: Actor
  readonly correlationId: string
  readonly deps: AppDeps
}
