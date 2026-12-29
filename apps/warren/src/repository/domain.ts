/**
 * Contract for the repository index: what an indexer may send and how much of it.
 * Documented in docs/repository.md; change both together.
 */
import { z } from "zod"
import { RelativePath } from "../compute/domain.ts"

export const MAX_REPOSITORIES_PER_PROJECT = 100
export const MAX_FILES_PER_REPOSITORY = 200_000
export const MAX_BATCH_FILES = 200
export const MAX_BATCH_UNCHANGED = 2000
export const MAX_SYMBOLS_PER_FILE = 2000
export const MAX_EDGES_PER_FILE = 500
export const MAX_IMPACT_DEPTH = 6
export const DEFAULT_IMPACT_DEPTH = 3
/** Paths listed for one group of duplicate candidates. */
export const MAX_DUPLICATE_PATHS = 20

export const SYMBOL_KINDS = [
  "function",
  "class",
  "interface",
  "type",
  "enum",
  "variable",
  "namespace",
  "method",
  "property",
] as const
export type SymbolKind = (typeof SYMBOL_KINDS)[number]

export const EDGE_KINDS = ["import", "reexport", "dynamic", "type"] as const
export type EdgeKind = (typeof EDGE_KINDS)[number]

/** Lower-case SHA-256 in hex. */
const Sha256 = z.string().regex(/^[0-9a-f]{64}$/)
/** One line of printable text: no control characters, so nothing stored spans lines. */
const line = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .regex(/^[^\p{Cc}]+$/u)

export const NewRepository = z.strictObject({
  name: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,62}$/, "lowercase letters, digits, . _ -"),
})
export type NewRepository = z.infer<typeof NewRepository>

export const StartSnapshot = z.strictObject({
  commit: z
    .string()
    .regex(/^[0-9a-f]{7,64}$/)
    .optional(),
  branch: line(200).optional(),
})
export type StartSnapshot = z.infer<typeof StartSnapshot>

export const SymbolInput = z
  .strictObject({
    name: line(200),
    kind: z.enum(SYMBOL_KINDS),
    exported: z.boolean(),
    startLine: z.number().int().min(1).max(10_000_000),
    endLine: z.number().int().min(1).max(10_000_000),
    /** Hash of the declaration's shape, for finding copies. The text itself is not sent. */
    signatureHash: Sha256.optional(),
  })
  .refine((s) => s.endLine >= s.startLine, { path: ["endLine"] })
export type SymbolInput = z.infer<typeof SymbolInput>

export const EdgeInput = z.strictObject({
  /** The import as written, such as `./store.ts` or `zod`. */
  specifier: line(500),
  kind: z.enum(EDGE_KINDS),
  /** The file it resolves to in this repository; omitted for a package. */
  toPath: RelativePath.optional(),
})
export type EdgeInput = z.infer<typeof EdgeInput>

export const FileInput = z.strictObject({
  path: RelativePath,
  hash: Sha256,
  bytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  language: z.string().regex(/^[a-z][a-z0-9+#.-]{0,31}$/),
  symbols: z.array(SymbolInput).max(MAX_SYMBOLS_PER_FILE).default([]),
  edges: z.array(EdgeInput).max(MAX_EDGES_PER_FILE).default([]),
})
export type FileInput = z.infer<typeof FileInput>

export const SnapshotBatch = z
  .strictObject({
    /** Files whose content is new or different: their symbols and edges are replaced. */
    files: z.array(FileInput).max(MAX_BATCH_FILES).default([]),
    /** Files whose hash is the one already stored: only marked as still present. */
    unchanged: z.array(RelativePath).max(MAX_BATCH_UNCHANGED).default([]),
  })
  .refine((b) => new Set(b.files.map((f) => f.path)).size === b.files.length, {
    path: ["files"],
    message: "a path may appear once",
  })
export type SnapshotBatch = z.infer<typeof SnapshotBatch>

/** A path given in a query string. */
export const PathQuery = RelativePath
/** A symbol name, or part of one, to search for. */
export const NameQuery = line(200)

/** Makes text match itself in a `LIKE ... ESCAPE '\'` pattern. */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, "\\$&")
}
