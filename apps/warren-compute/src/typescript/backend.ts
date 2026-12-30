/** The backend that is always there: every capability, in this process, in TypeScript. */
import { stat } from "node:fs/promises"
import { ComputeFailure } from "bunny-warren/compute"
import type { BackendOutput, BackendRequest, BackendStatus, ComputeBackend } from "../backend.ts"
import { resolveInside } from "../paths.ts"

type Run = (request: BackendRequest, signal: AbortSignal) => Promise<BackendOutput>

async function contentHash(request: BackendRequest, signal: AbortSignal): Promise<BackendOutput> {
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

const RUNNERS: Readonly<Record<string, Run>> = { "content.hash": contentHash }

export class TypeScriptBackend implements ComputeBackend {
  readonly name = "typescript"

  async probe(): Promise<BackendStatus> {
    return { available: true, version: Bun.version, capabilities: Object.keys(RUNNERS) }
  }

  async run(request: BackendRequest, signal: AbortSignal): Promise<BackendOutput> {
    const run = RUNNERS[request.capability]
    if (run === undefined) {
      throw new ComputeFailure("unsupported", `typescript does not offer ${request.capability}`)
    }
    try {
      return await run(request, signal)
    } catch (err) {
      if (signal.aborted) throw signal.reason
      throw err
    }
  }
}
