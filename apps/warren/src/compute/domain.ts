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
/** Most items any capability lists in one result. */
export const MAX_COMPUTE_RESULTS = 10_000

/** Dotted lower-case name, such as `content.hash`. */
export const Capability = z.string().regex(/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*){1,3}$/)
export type Capability = z.infer<typeof Capability>

export const ComputeLimits = z.strictObject({
  maxOutputBytes: z.number().int().min(1).max(MAX_COMPUTE_OUTPUT_BYTES).default(65_536),
  /** Upper bound on listed items. A backend that stops here sets `truncated`. */
  maxResults: z.number().int().min(1).max(MAX_COMPUTE_RESULTS).default(1000),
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

export const MAX_EXCLUDE_GLOBS = 64
export const MAX_SEARCH_PATHS = 1000
export const MAX_SEARCH_QUERY_CHARS = 1024
/** A regular expression longer than this is refused before it is compiled. */
export const MAX_SEARCH_REGEX_CHARS = 256
export const MAX_SEARCH_PREVIEW_CHARS = 200

/** A glob matched against a path relative to the root, with forward slashes. */
const Glob = z
  .string()
  .min(1)
  .max(256)
  .refine((g) => !g.includes("\0") && !g.includes("\\"), "must use forward slashes")

/** A git object id, full or abbreviated. Hexadecimal only, so it can never be an option. */
const ObjectId = z.string().regex(/^[0-9a-f]{7,40}$/)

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

  "filesystem.scan": {
    input: z.strictObject({
      root: Root,
      /** Directory to list, relative to the root. Default: the root itself. */
      prefix: RelativePath.optional(),
      exclude: z.array(Glob).max(MAX_EXCLUDE_GLOBS).optional(),
      /** `nextCursor` of the previous page: listing resumes after this path. */
      cursor: RelativePath.optional(),
    }),
    output: z.strictObject({
      /** `git`: listed by git, so `.gitignore` was honoured. `walk`: read from the directories. */
      source: z.enum(["git", "walk"]),
      files: z
        .array(
          z.strictObject({
            path: RelativePath,
            bytes: z.number().int().min(0),
            binary: z.boolean(),
          }),
        )
        .max(MAX_COMPUTE_RESULTS),
      /** Present when more files remain. Pass it as `cursor` for the next page. */
      nextCursor: RelativePath.optional(),
    }),
  },

  "code.search": {
    input: z
      .strictObject({
        root: Root,
        query: z
          .string()
          .min(1)
          .max(MAX_SEARCH_QUERY_CHARS)
          .refine((q) => !/[\0\r\n]/.test(q), "must be one line"),
        mode: z.enum(["literal", "regex"]).default("literal"),
        /** Files to search. Without `paths`, every listed file below `prefix` (or the root). */
        paths: z.array(RelativePath).min(1).max(MAX_SEARCH_PATHS).optional(),
        prefix: RelativePath.optional(),
        caseSensitive: z.boolean().default(true),
        maxMatchesPerFile: z.number().int().min(1).max(1000).default(20),
      })
      .refine((i) => i.paths === undefined || i.prefix === undefined, {
        message: "give paths or prefix, not both",
      })
      .refine((i) => i.mode !== "regex" || i.query.length <= MAX_SEARCH_REGEX_CHARS, {
        message: "regular expression too long",
      }),
    output: z.strictObject({
      matches: z
        .array(
          z.strictObject({
            path: RelativePath,
            /** 1-based. */
            line: z.number().int().min(1),
            /** 1-based, in UTF-16 code units from the start of the line. */
            column: z.number().int().min(1),
            preview: z.string().max(MAX_SEARCH_PREVIEW_CHARS),
          }),
        )
        .max(MAX_COMPUTE_RESULTS),
      /** Files read up to the point the search stopped. */
      filesSearched: z.number().int().min(0),
      /** Files left unread: binary, over the size cap, or not a readable file. */
      filesSkipped: z.number().int().min(0),
    }),
  },

  "repository.diff": {
    input: z.strictObject({
      root: Root,
      /** Commit to compare the work tree with. Default: `HEAD`. */
      base: ObjectId.optional(),
    }),
    output: z.strictObject({
      /** Null in a repository that has no commit yet. */
      head: z
        .string()
        .regex(/^[0-9a-f]{40,64}$/)
        .nullable(),
      /** Null when `HEAD` is detached. */
      branch: z.string().min(1).max(255).nullable(),
      entries: z
        .array(
          z.strictObject({
            status: z.enum(["added", "modified", "deleted", "renamed"]),
            path: RelativePath,
            /** Where a renamed file was. */
            previousPath: RelativePath.optional(),
          }),
        )
        .max(MAX_COMPUTE_RESULTS),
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
