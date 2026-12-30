/**
 * PERF-0003: `repository.diff` of this checkout against HEAD, with git started in three
 * rounds (`before-repository-diff.ts`, the code as it was) and in two (the code as it is).
 */
import { realpath } from "node:fs/promises"
import { resolve } from "node:path"
import { repositoryDiff as after } from "../../../../apps/warren-compute/src/typescript/repository-diff.ts"
import { repositoryDiff as before } from "./before-repository-diff.ts"

const root = await realpath(process.env["PERF_ROOT"] ?? resolve(import.meta.dir, "../../../.."))
const request = {
  capability: "repository.diff",
  input: { root },
  limits: { maxResults: 10_000, maxOutputBytes: 1 << 23 },
}
const context = { git: "git" }

export async function threeRounds(): Promise<string> {
  return JSON.stringify(await before(request as never, new AbortController().signal, context))
}

export async function twoRounds(): Promise<string> {
  return JSON.stringify(await after(request as never, new AbortController().signal, context))
}
