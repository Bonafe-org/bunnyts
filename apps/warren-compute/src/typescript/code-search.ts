/** `code.search`: lines below a root that contain a literal or match a regular expression. */
import { stat } from "node:fs/promises"
import { ComputeFailure, MAX_SEARCH_PREVIEW_CHARS } from "bunny-warren/compute"
import { resolveInside } from "../paths.ts"
import { FILES_AT_ONCE, loadAhead } from "./ahead.ts"
import {
  type FileFacts,
  FileInspector,
  hasBinaryExtension,
  listFiles,
  looksBinary,
} from "./files.ts"
import { OutputBudget } from "./output.ts"
import type { Run } from "./runner.ts"

/** A larger file is not read: it is generated or data far more often than source. */
export const MAX_SEARCH_FILE_BYTES = 1024 * 1024

/** How long the search may hold the thread before letting timers and cancellation in. */
const YIELD_AFTER_MS = 20

/** Characters of the line kept before a match that would otherwise fall out of the preview. */
const PREVIEW_LEAD_CHARS = 40

interface Match {
  readonly path: string
  readonly line: number
  readonly column: number
  readonly preview: string
}

/** Where the next match at or after `from` starts and ends in `line`, or null. */
type Finder = (line: string, from: number) => { index: number; end: number } | null

function finder(query: string, mode: string, caseSensitive: boolean): Finder {
  if (mode === "literal" && caseSensitive) {
    return (line, from) => {
      const index = line.indexOf(query, from)
      return index === -1 ? null : { index, end: index + query.length }
    }
  }
  const source = mode === "literal" ? query.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&") : query
  let pattern: RegExp
  try {
    pattern = new RegExp(source, caseSensitive ? "gu" : "giu")
  } catch {
    throw new ComputeFailure("invalid_input", "query is not a valid regular expression")
  }
  return (line, from) => {
    pattern.lastIndex = from
    for (let found = pattern.exec(line); found !== null; found = pattern.exec(line)) {
      if (found[0].length > 0) return { index: found.index, end: found.index + found[0].length }
      // An empty match says nothing about the line; step past it or `exec` repeats it.
      if (pattern.lastIndex >= line.length) return null
      pattern.lastIndex++
    }
    return null
  }
}

function preview(line: string, index: number, end: number): string {
  if (line.length <= MAX_SEARCH_PREVIEW_CHARS) return line
  const start = end <= MAX_SEARCH_PREVIEW_CHARS ? 0 : Math.max(0, index - PREVIEW_LEAD_CHARS)
  return line.slice(start, start + MAX_SEARCH_PREVIEW_CHARS)
}

/**
 * Stops the search when it was abandoned or has run out of time. The registry's timer
 * cannot fire while a loop holds the thread, so the clock is read here as well.
 */
class Pace {
  readonly #signal: AbortSignal
  readonly #deadlineMs: number
  readonly #deadlineAt: number
  #yieldedAt = performance.now()

  constructor(signal: AbortSignal, deadlineMs: number) {
    this.#signal = signal
    this.#deadlineMs = deadlineMs
    this.#deadlineAt = this.#yieldedAt + deadlineMs
  }

  /** Throws when the work must stop. True when it is time to give the thread away. */
  due(): boolean {
    if (this.#signal.aborted) throw this.#signal.reason
    const now = performance.now()
    if (now > this.#deadlineAt) {
      throw new ComputeFailure("deadline_exceeded", `no result within ${this.#deadlineMs} ms`)
    }
    if (now - this.#yieldedAt < YIELD_AFTER_MS) return false
    this.#yieldedAt = now
    return true
  }
}

const breathe = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

/** A path the request named. Leaving the root is refused; anything else unusable is null. */
async function namedFile(root: string, path: string): Promise<FileFacts | null> {
  const absolute = await resolveInside(root, path)
  if (absolute === null) return null
  try {
    const info = await stat(absolute)
    return info.isFile() ? { absolute, bytes: info.size } : null
  } catch {
    return null
  }
}

export const codeSearch: Run = async (request, signal, context) => {
  const root = request.input["root"] as string
  const query = request.input["query"] as string
  const mode = request.input["mode"] as string
  const named = request.input["paths"] as string[] | undefined
  const perFile = request.input["maxMatchesPerFile"] as number
  const find = finder(query, mode, request.input["caseSensitive"] as boolean)
  // A file without the literal anywhere has no line with it: skip the walk over its lines.
  const mustContain = mode === "literal" && request.input["caseSensitive"] === true ? query : null

  const inspector = new FileInspector(root)
  const candidates =
    named ??
    (
      await listFiles(
        root,
        { prefix: request.input["prefix"] as string | undefined },
        signal,
        context,
      )
    ).paths

  const pace = new Pace(signal, request.deadlineMs)
  const decoder = new TextDecoder()
  const budget = new OutputBudget<Match>(request.limits)
  let filesSearched = 0
  let filesSkipped = 0
  let truncated = false

  /** The bytes of a file worth searching, or null for one that is skipped. */
  const read = async (path: string): Promise<{ path: string; bytes: Uint8Array | null }> => {
    signal.throwIfAborted()
    const file = named === undefined ? await inspector.inspect(path) : await namedFile(root, path)
    if (file === null || file.bytes > MAX_SEARCH_FILE_BYTES || hasBinaryExtension(path)) {
      return { path, bytes: null }
    }
    try {
      const bytes = await Bun.file(file.absolute).bytes()
      const searchable = bytes.byteLength <= MAX_SEARCH_FILE_BYTES && !looksBinary(bytes)
      return { path, bytes: searchable ? bytes : null }
    } catch {
      return { path, bytes: null }
    }
  }

  // Files are read a few at a time, ahead of the one being searched, and searched in
  // order: matches, counts and the point where the search stops are those of reading
  // one file at a time. At most `FILES_AT_ONCE` files of up to 1 MiB are held at once.
  files: for await (const { path, bytes } of loadAhead(candidates, FILES_AT_ONCE, read)) {
    if (pace.due()) await breathe()
    if (bytes === null) {
      filesSkipped++
      continue
    }
    filesSearched++
    const text = decoder.decode(bytes)
    if (mustContain !== null && !text.includes(mustContain)) continue

    let inFile = 0
    let lineNumber = 0
    for (let start = 0; start <= text.length;) {
      const newline = text.indexOf("\n", start)
      const stop = newline === -1 ? text.length : newline
      const line = text.slice(start, stop > start && text[stop - 1] === "\r" ? stop - 1 : stop)
      start = stop + 1
      lineNumber++
      if (pace.due()) await breathe()
      for (let hit = find(line, 0); hit !== null; hit = find(line, hit.end)) {
        if (inFile === perFile) {
          truncated = true
          continue files
        }
        const match: Match = {
          path,
          line: lineNumber,
          column: hit.index + 1,
          preview: preview(line, hit.index, hit.end),
        }
        if (!budget.add(match)) {
          truncated = true
          break files
        }
        inFile++
      }
    }
  }
  return { output: { matches: budget.items, filesSearched, filesSkipped }, truncated }
}
