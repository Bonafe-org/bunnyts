/** `content.hash`: SHA-256 of files below a root. */
import { stat } from "node:fs/promises"
import { resolveInside } from "../paths.ts"
import type { Run } from "./runner.ts"

export const contentHash: Run = async (request, signal) => {
  const root = request.input["root"] as string
  const paths = request.input["paths"] as string[]
  const files: Record<string, unknown>[] = []
  const listed = paths.slice(0, request.limits.maxResults)
  for (const path of listed) {
    signal.throwIfAborted()
    const target = await resolveInside(root, path)
    if (target === null) {
      files.push({ path, error: "not_found" })
      continue
    }
    if (!(await stat(target)).isFile()) {
      files.push({ path, error: "not_a_file" })
      continue
    }
    const hasher = new Bun.CryptoHasher("sha256")
    let bytes = 0
    // Streamed, so a large file costs one chunk of memory, not its size.
    for await (const chunk of Bun.file(target).stream()) {
      signal.throwIfAborted()
      hasher.update(chunk)
      bytes += chunk.byteLength
    }
    files.push({ path, sha256: hasher.digest("hex"), bytes })
  }
  return { output: { algorithm: "sha256", files }, truncated: listed.length < paths.length }
}
