/** Finds the files whose contents hold a word, through `code.search`, for context selection. */
import { ComputeRequest } from "bunny-warren/compute"
import type { ComputeRegistry } from "./backend.ts"

/** Lines counted per file. More say nothing more about which file is meant. */
const LINES_PER_FILE = 3

export interface ContentSearchOptions {
  readonly registry: ComputeRegistry
  /** The directory that was indexed. It must be one the registry is allowed to read. */
  readonly root: string
  /** A word in more files than this is reported as `tooMany`. Default 40, at most 200. */
  readonly maxFiles?: number
  /** Limit for one search, in milliseconds. Default 10 000. */
  readonly deadlineMs?: number
  readonly signal?: AbortSignal
}

/** What `selectContext` of `bunny-warren-langgraph` takes as `content`. */
export type ContentSearcher = (
  word: string,
) => Promise<{ files: { path: string; lines: number }[]; tooMany: boolean }>

/**
 * A searcher over the files below `root`. A word is matched at the start of a word,
 * ignoring case, and only letters, digits and hyphens are accepted, so nothing a
 * question says can become a pattern. The search stops as soon as the word is known to
 * be in too many files.
 */
export function contentSearch(options: ContentSearchOptions): ContentSearcher {
  const maxFiles = Math.min(200, Math.max(1, Math.trunc(options.maxFiles ?? 40)))
  let searches = 0
  return async (word) => {
    if (!/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(word) || word.length > 64) {
      return { files: [], tooMany: false }
    }
    const result = await options.registry.execute(
      `content-${++searches}`,
      ComputeRequest.parse({
        schemaVersion: 1,
        capability: "code.search",
        input: {
          root: options.root,
          query: `\\b${word}`,
          mode: "regex",
          caseSensitive: false,
          maxMatchesPerFile: LINES_PER_FILE,
        },
        // One file past the limit is enough to know there are too many.
        limits: { maxResults: maxFiles * LINES_PER_FILE + 1 },
        deadlineMs: options.deadlineMs ?? 10_000,
      }),
      options.signal ?? new AbortController().signal,
    )
    const lines = new Map<string, number>()
    for (const match of result.output["matches"] as { path: string }[]) {
      lines.set(match.path, (lines.get(match.path) ?? 0) + 1)
    }
    const tooMany = lines.size > maxFiles
    return {
      files: tooMany ? [] : [...lines].map(([path, count]) => ({ path, lines: count })),
      tooMany,
    }
  }
}
