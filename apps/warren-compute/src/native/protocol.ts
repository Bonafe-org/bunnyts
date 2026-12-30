/**
 * What a native compute program reads and writes: one JSON object per line on stdin and
 * stdout, one process per request. Documented in apps/warren/docs/compute.md.
 */
import { Capability, ComputeErrorCode } from "bunny-warren/compute"
import { z } from "zod"

export const NATIVE_PROTOCOL = 1

/** Printed, alone, by `<program> --capabilities`. */
export const NativeDescription = z.strictObject({
  protocol: z.literal(NATIVE_PROTOCOL),
  version: z.string().min(1).max(63),
  capabilities: z.array(Capability).max(64),
})

/** Written to the program's stdin, followed by end of input. */
export interface NativeRequest {
  readonly protocol: typeof NATIVE_PROTOCOL
  readonly id: string
  readonly capability: string
  readonly input: Record<string, unknown>
  readonly limits: { readonly maxOutputBytes: number; readonly maxResults: number }
  readonly deadlineMs: number
}

/** The program's whole answer. */
export const NativeResponse = z.discriminatedUnion("ok", [
  z.strictObject({
    id: z.string(),
    ok: z.literal(true),
    output: z.record(z.string(), z.unknown()),
    truncated: z.boolean(),
  }),
  z.strictObject({
    id: z.string(),
    ok: z.literal(false),
    code: ComputeErrorCode,
    message: z.string().max(2000),
  }),
])
