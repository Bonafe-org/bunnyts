/**
 * Frames exchanged on the worker connection. MessagePack-encoded, one frame per
 * WebSocket message. Documented in docs/workers.md; change both together.
 */
import { z } from "zod"
import { Label } from "./task.ts"

export const WORKER_PROTOCOL = 1
export const WORKER_SUBPROTOCOL = "warren.worker.v1"
/** Largest frame accepted in either direction. Bulk output does not belong here. */
export const MAX_FRAME_BYTES = 256 * 1024

const LeaseRef = z.strictObject({ leaseId: z.uuid(), fencing: z.number().int().min(1) })
export type LeaseRef = z.infer<typeof LeaseRef>

const seq = z.number().int().min(0)
const text = z.string().max(2000)

export const WorkerFrame = z.discriminatedUnion("t", [
  z.strictObject({
    t: z.literal("hello"),
    protocol: z.literal(WORKER_PROTOCOL),
    labels: z.array(Label).max(32),
    slots: z.number().int().min(1).max(64),
    /** Leases the worker still holds from an earlier connection. */
    leases: z.array(LeaseRef).max(64),
  }),
  z.strictObject({ t: z.literal("heartbeat"), leases: z.array(z.uuid()).max(64) }),
  z.strictObject({ t: z.literal("started"), seq, ...LeaseRef.shape }),
  z.strictObject({
    t: z.literal("progress"),
    seq,
    ...LeaseRef.shape,
    message: text.optional(),
    percent: z.number().min(0).max(100).optional(),
  }),
  z.strictObject({
    t: z.literal("complete"),
    seq,
    ...LeaseRef.shape,
    result: z.record(z.string(), z.unknown()),
  }),
  z.strictObject({
    t: z.literal("fail"),
    seq,
    ...LeaseRef.shape,
    error: text,
    retryable: z.boolean(),
  }),
  z.strictObject({ t: z.literal("cancelled"), seq, ...LeaseRef.shape }),
])
export type WorkerFrame = z.infer<typeof WorkerFrame>

export interface Assignment {
  readonly leaseId: string
  readonly fencing: number
  readonly expiresAt: string
  /**
   * A token for this lease only: it reaches the task's project, for reporting usage and
   * holding budget, and dies with the lease. Hand this to the code that does the work,
   * never the worker's own token.
   */
  readonly credential: string
  readonly task: {
    readonly id: string
    readonly projectId: string
    readonly kind: string
    readonly input: Record<string, unknown>
    readonly correlationId: string
  }
}

/** Why the control plane refused a lease-scoped frame. */
export type Refusal = "stale_lease" | "unknown_lease" | "invalid"

export type ServerFrame =
  | {
      t: "welcome"
      workerId: string
      heartbeatMs: number
      leaseTtlMs: number
      /** Leases from the hello that are still valid: keep working. */
      keep: string[]
      /** Leases from the hello that are no longer the worker's: stop, discard results. */
      abort: string[]
    }
  | ({ t: "assign" } & Assignment)
  | { t: "cancel"; leaseId: string }
  | { t: "heartbeat_ack"; abort: string[] }
  | { t: "ack"; seq: number; ok: true }
  | { t: "ack"; seq: number; ok: false; reason: Refusal }

/** WebSocket close codes used by the control plane. */
export const CLOSE = {
  /** The worker's credential was revoked or its actor disabled. Do not reconnect with it. */
  unauthorized: 4401,
  protocol: 4400,
  replaced: 4409,
  overloaded: 4429,
} as const
