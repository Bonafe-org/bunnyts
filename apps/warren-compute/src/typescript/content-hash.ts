/** `content.hash`: SHA-256 of files below a root. */
import { stat } from "node:fs/promises"
import { resolveInside } from "../paths.ts"
import { FILES_AT_ONCE, loadAhead } from "./ahead.ts"
import type { Run } from "./runner.ts"

/**
 * A file up to this size is read in one piece. With `FILES_AT_ONCE` of them open, that
 * holds at most 4 MiB; anything larger is streamed.
 */
export const WHOLE_FILE_BYTES = 256 * 1024

export const contentHash: Run = async (request, signal) => {
  const root = request.input["root"] as string
  const paths = request.input["paths"] as string[]
  const listed = paths.slice(0, request.limits.maxResults)

  const hash = async (path: string): Promise<Record<string, unknown>> => {
    signal.throwIfAborted()
    const target = await resolveInside(root, path)
    if (target === null) return { path, error: "not_found" }
    const info = await stat(target)
    if (!info.isFile()) return { path, error: "not_a_file" }
    const hasher = new Bun.CryptoHasher("sha256")
    if (info.size <= WHOLE_FILE_BYTES) {
      // One read for a small file: a stream costs several times as much to set up.
      const whole = await Bun.file(target).bytes()
      return { path, sha256: hasher.update(whole).digest("hex"), bytes: whole.byteLength }
    }
    let bytes = 0
    // Streamed, so a large file costs one chunk of memory, not its size.
    for await (const chunk of Bun.file(target).stream()) {
      signal.throwIfAborted()
      hasher.update(chunk)
      bytes += chunk.byteLength
    }
    return { path, sha256: hasher.digest("hex"), bytes }
  }

  // Several files are open at once; the answer keeps the order of the request, and a path
  // that is refused fails the request as it would have when its turn came.
  const files: Record<string, unknown>[] = []
  for await (const file of loadAhead(listed, FILES_AT_ONCE, hash)) files.push(file)
  return { output: { algorithm: "sha256", files }, truncated: listed.length < paths.length }
}
