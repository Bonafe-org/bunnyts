/**
 * Contract for deterministic compute work: what a request and a result look like, whatever
 * backend runs it. Documented in docs/compute.md; change both together.
 */
import { z } from "zod"

export const COMPUTE_SCHEMA_VERSION = 1

/**
 * Largest serialized `output` a result may carry. A result travels in one worker frame
 * (256 KiB), so this leaves room for the envelope around it.
 */
export const MAX_COMPUTE_OUTPUT_BYTES = 192 * 1024
export const MAX_COMPUTE_DEADLINE_MS = 600_000

/** Dotted lower-case name, such as `content.hash`. */
export const Capability = z.string().regex(/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*){1,3}$/)
export type Capability = z.infer<typeof Capability>

export const ComputeLimits = z.strictObject({
  maxOutputBytes: z.number().int().min(1).max(MAX_COMPUTE_OUTPUT_BYTES).default(65_536),
  /** Upper bound on listed items. A backend that stops here sets `truncated`. */
  maxResults: z.number().int().min(1).max(10_000).default(1000),
})
export type ComputeLimits = z.infer<typeof ComputeLimits>

/** The `input` of a task whose kind is `compute.<capability>`. */
export const ComputeRequest = z.strictObject({
  schemaVersion: z.literal(COMPUTE_SCHEMA_VERSION),
  capability: Capability,
  input: z.record(z.string(), z.unknown()).default({}),
  /** Wall-clock limit for one attempt, fallback included. */
  deadlineMs: z.number().int().min(1).max(MAX_COMPUTE_DEADLINE_MS).default(30_000),
  limits: ComputeLimits.prefault({}),
})
export type ComputeRequest = z.infer<typeof ComputeRequest>

export const ComputeErrorCode = z.enum([
  "invalid_input",
  "unsupported",
  "deadline_exceeded",
  "cancelled",
  "resource_exhausted",
  "backend_failed",
])
export type ComputeErrorCode = z.infer<typeof ComputeErrorCode>

/** Only a backend fault may succeed on another attempt; the rest repeat exactly. */
const RETRYABLE: ReadonlySet<ComputeErrorCode> = new Set(["backend_failed"])

export class ComputeFailure extends Error {
  readonly code: ComputeErrorCode
  constructor(code: ComputeErrorCode, message: string) {
    super(message)
    this.name = "ComputeFailure"
    this.code = code
  }
  get retryable(): boolean {
    return RETRYABLE.has(this.code)
  }
}

export const ComputeProvenance = z.strictObject({
  backend: z.string().min(1).max(63),
  backendVersion: z.string().min(1).max(63),
  durationMs: z.number().min(0),
  /** Present when a preferred backend failed and this one answered instead. */
  fallback: z.strictObject({ from: z.string().min(1).max(63), code: ComputeErrorCode }).optional(),
})
export type ComputeProvenance = z.infer<typeof ComputeProvenance>

/** The `result` of a succeeded compute task. */
export const ComputeResult = z.strictObject({
  schemaVersion: z.literal(COMPUTE_SCHEMA_VERSION),
  capability: Capability,
  output: z.record(z.string(), z.unknown()),
  /** True when a limit cut the output short. Narrow the request to see the rest. */
  truncated: z.boolean(),
  provenance: ComputeProvenance,
})
export type ComputeResult = z.infer<typeof ComputeResult>

/** A path below a root: forward slashes, no empty, `.` or `..` segment, not absolute. */
export const RelativePath = z
  .string()
  .min(1)
  .max(1024)
  .refine(
    (p) =>
      !p.includes("\0") &&
      !p.includes("\\") &&
      !p.startsWith("/") &&
      !/^[a-zA-Z]:/.test(p) &&
      p.split("/").every((s) => s !== "" && s !== "." && s !== ".."),
    "must be a relative path with forward slashes and no '.' or '..' segment",
  )

/** A directory the worker was authorised to read. Absolute; checked again by the worker. */
const Root = z.string().min(1).max(1024)

export interface CapabilitySpec {
  readonly input: z.ZodType<Record<string, unknown>>
  readonly output: z.ZodType<Record<string, unknown>>
}

/**
 * Every capability a backend may offer, with the shape of its input and output. A backend
 * advertising a name that is not here is ignored: there is nothing to check it against.
 */
export const CAPABILITIES = {
  "content.hash": {
    input: z.strictObject({ root: Root, paths: z.array(RelativePath).min(1).max(10_000) }),
    output: z.strictObject({
      algorithm: z.literal("sha256"),
      files: z.array(
        z.union([
          z.strictObject({
            path: RelativePath,
            sha256: z.string().regex(/^[0-9a-f]{64}$/),
            bytes: z.number().int().min(0),
          }),
          z.strictObject({ path: RelativePath, error: z.enum(["not_found", "not_a_file"]) }),
        ]),
      ),
    }),
  },
} as const satisfies Record<string, CapabilitySpec>

export type CapabilityName = keyof typeof CAPABILITIES

export function isCapabilityName(name: string): name is CapabilityName {
  return Object.hasOwn(CAPABILITIES, name)
}

/** Task kind that carries a request for `capability`. */
export function computeKind(capability: string): string {
  return `compute.${capability}`
}

/** Worker label saying "I can run `capability`". Put it in a task's `requiredLabels`. */
export function capabilityLabel(capability: string): string {
  return `compute:${capability}`
}

/** Worker label naming a backend it has, for an operator choosing where work goes. */
export function backendLabel(backend: string): string {
  return `compute-backend:${backend}`
}
