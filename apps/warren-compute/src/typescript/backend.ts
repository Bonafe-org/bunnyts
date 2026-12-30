/** The backend that is always there: every capability, in this process, in TypeScript. */
import { ComputeFailure } from "bunny-warren/compute"
import type { BackendOutput, BackendRequest, BackendStatus, ComputeBackend } from "../backend.ts"
import { codeSearch } from "./code-search.ts"
import { contentHash } from "./content-hash.ts"
import { filesystemScan } from "./filesystem-scan.ts"
import { repositoryDiff } from "./repository-diff.ts"
import type { Run, RunContext } from "./runner.ts"

const RUNNERS: Readonly<Record<string, Run>> = {
  "code.search": codeSearch,
  "content.hash": contentHash,
  "filesystem.scan": filesystemScan,
  "repository.diff": repositoryDiff,
}

export interface TypeScriptBackendOptions {
  /** The git program. Default `git`, found through `PATH`. */
  readonly git?: string
}

export class TypeScriptBackend implements ComputeBackend {
  readonly name = "typescript"
  readonly #context: RunContext

  constructor(options: TypeScriptBackendOptions = {}) {
    this.#context = { git: options.git ?? "git" }
  }

  async probe(): Promise<BackendStatus> {
    return { available: true, version: Bun.version, capabilities: Object.keys(RUNNERS) }
  }

  async run(request: BackendRequest, signal: AbortSignal): Promise<BackendOutput> {
    const run = RUNNERS[request.capability]
    if (run === undefined) {
      throw new ComputeFailure("unsupported", `typescript does not offer ${request.capability}`)
    }
    try {
      return await run(request, signal, this.#context)
    } catch (err) {
      if (signal.aborted) throw signal.reason
      throw err
    }
  }
}
