import type { SQL } from "bun"
import { z } from "zod"
import type { Actor } from "../domain/actor.ts"
import { WarrenError } from "../errors.ts"

/** Largest request body accepted, in bytes. Events carry references, not artifacts. */
export const MAX_BODY_BYTES = 256 * 1024
export const MAX_PAGE = 500

export interface AppDeps {
  readonly sql: SQL
  /** Called after an event commits, so the relay can publish without waiting for its tick. */
  readonly onEventAppended?: () => void
  /** Extra readiness probe (the broker). Database readiness is always checked. */
  readonly brokerReady?: () => boolean
  /** Worker connections. Without it tasks are stored but nobody is told about them. */
  readonly hub?: {
    dispatch(): Promise<void>
    cancel(workerId: string, leaseId: string): void
  }
}

export const Uuid = z.uuid()

export function json(status: number, body: unknown, correlationId?: string): Response {
  return Response.json(body, {
    status,
    headers: correlationId === undefined ? {} : { "x-correlation-id": correlationId },
  })
}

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
  const parsed = schema.safeParse(raw)
  if (!parsed.success) {
    const where = parsed.error.issues.map((i) => i.path.join(".") || "(body)").join(", ")
    throw new WarrenError(422, "invalid_body", `invalid fields: ${where}`)
  }
  return parsed.data
}

export interface Ctx {
  readonly req: Request
  readonly url: URL
  readonly actor: Actor
  readonly correlationId: string
  readonly deps: AppDeps
}
