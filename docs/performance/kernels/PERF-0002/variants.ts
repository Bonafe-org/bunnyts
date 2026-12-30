/**
 * PERF-0002: `listFiles` of this checkout, with git asked its two questions one after the
 * other (`before-files.ts`, the code as it was) and both at once (the code as it is).
 * `PERF_ROOT` names another directory to list; one that is not a work tree is walked.
 */
import { realpath } from "node:fs/promises"
import { resolve } from "node:path"
import { listFiles as after } from "../../../../apps/warren-compute/src/typescript/files.ts"
import { listFiles as before } from "./before-files.ts"

const root = await realpath(process.env["PERF_ROOT"] ?? resolve(import.meta.dir, "../../../.."))
const context = { git: "git" }

const answer = (listing: { source: string; paths: readonly string[] }): string =>
  `${listing.source}\n${listing.paths.join("\n")}`

export async function sequential(): Promise<string> {
  return answer(await before(root, {}, new AbortController().signal, context))
}

export async function together(): Promise<string> {
  return answer(await after(root, {}, new AbortController().signal, context))
}
