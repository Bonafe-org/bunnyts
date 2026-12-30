/**
 * The TypeScript variant of PERF-0001: the backend of the checkout this file is in, called
 * in process. The recorded run used two checkouts, `main` (one file at a time) and the
 * branch of #89 (16 at once); `paths.txt` is the first 1000 text files `git ls-files` lists.
 */
import { realpath } from "node:fs/promises"
import { resolve } from "node:path"
import { contentHash } from "../../../../apps/warren-compute/src/typescript/content-hash.ts"

const root = await realpath(resolve(import.meta.dir, "../../../.."))
const paths = (await Bun.file(resolve(import.meta.dir, "paths.txt")).text())
  .split("\n")
  .filter(Boolean)
const request = {
  input: { root, paths },
  limits: { maxResults: 10_000, maxOutputBytes: 1 << 24 },
  deadlineMs: 60_000,
}

export async function typescript(): Promise<string> {
  const result = await contentHash(request as never, new AbortController().signal, { git: "git" })
  const files = result.output["files"] as { sha256: string; path: string }[]
  return files.map((file) => `${file.sha256}  ${file.path}`).join("\n")
}
