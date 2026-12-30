/** `filesystem.scan`: the files below a root, a page at a time. */
import { comparePaths, FileInspector, hasBinaryExtension, listFiles, SNIFF_BYTES } from "./files.ts"
import { OutputBudget } from "./output.ts"
import type { Run } from "./runner.ts"

interface ScannedFile {
  readonly path: string
  readonly bytes: number
  readonly binary: boolean
}

/** Files looked at together. Order is kept, so this only shortens the wait on the disk. */
const BATCH = 32

/** Index of the first path after `cursor` in a sorted list. */
function firstAfter(paths: readonly string[], cursor: string): number {
  let low = 0
  let high = paths.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (comparePaths(paths[middle]!, cursor) <= 0) low = middle + 1
    else high = middle
  }
  return low
}

export const filesystemScan: Run = async (request, signal, context) => {
  const root = request.input["root"] as string
  const cursor = request.input["cursor"] as string | undefined
  const listing = await listFiles(
    root,
    {
      prefix: request.input["prefix"] as string | undefined,
      exclude: request.input["exclude"] as string[] | undefined,
    },
    signal,
    context,
  )
  const inspector = new FileInspector(root)
  const describe = async (path: string): Promise<ScannedFile | null> => {
    const file = await inspector.inspect(path)
    if (file === null) return null
    if (hasBinaryExtension(path)) return { path, bytes: file.bytes, binary: true }
    try {
      const head = await Bun.file(file.absolute).slice(0, SNIFF_BYTES).bytes()
      return { path, bytes: file.bytes, binary: head.includes(0) }
    } catch {
      return null // Unreadable: listed files are ones a search could open.
    }
  }

  const budget = new OutputBudget<ScannedFile>(request.limits)
  let truncated = false
  const { paths } = listing
  page: for (let at = cursor === undefined ? 0 : firstAfter(paths, cursor); at < paths.length;) {
    signal.throwIfAborted()
    const batch = await Promise.all(paths.slice(at, at + BATCH).map(describe))
    at += BATCH
    for (const file of batch) {
      if (file === null) continue
      if (!budget.add(file, file.path)) {
        truncated = true
        break page
      }
    }
  }
  const files = budget.items
  return {
    output: {
      source: listing.source,
      files,
      ...(truncated ? { nextCursor: files.at(-1)!.path } : {}),
    },
    truncated,
  }
}
