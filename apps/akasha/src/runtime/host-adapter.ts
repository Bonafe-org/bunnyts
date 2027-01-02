/** Adapters for everything that runs inside Akasha's own child process: modules, libraries, WebAssembly. */
import { resolve } from "node:path"
import { AkashaError } from "../errors.ts"
import {
  type AdapterStatus,
  type Artifact,
  type ExecutionRequest,
  type ExecutionResult,
  type MeasureRequest,
  type MeasureResult,
  PLATFORM,
  type RuntimeAdapter,
  type RuntimeIdentity,
  type RuntimeSession,
  type RuntimeTarget,
} from "./adapter.ts"
import { HostLost, HostProcess } from "./host-process.ts"
import type { HostRequest } from "./messages.ts"

const LOAD_TIMEOUT_MS = 20_000

function loadRequest(artifact: Artifact): HostRequest {
  if (artifact.kind === "module") {
    const extension = /\.[mc]?([tj]sx?)$/i.exec(artifact.file)?.[1]?.toLowerCase() ?? "ts"
    return {
      type: "load-module",
      // The child recognizes the file by this exact spelling.
      file: resolve(artifact.file),
      text: artifact.text,
      loader: extension as "ts" | "tsx" | "js" | "jsx",
      functionName: artifact.functionName,
    }
  }
  if (artifact.kind === "library") {
    const { backend, path, interface: abi } = artifact
    return { type: "load-library", backend, path, interface: abi }
  }
  throw new AkashaError("unsupported", "a program cannot be loaded into another process")
}

class HostSession implements RuntimeSession {
  readonly runtime: RuntimeIdentity
  readonly coldStartMs: number
  readonly #artifact: Artifact
  #host: HostProcess | undefined
  #prepared: HostRequest | undefined

  private constructor(
    artifact: Artifact,
    runtime: RuntimeIdentity,
    host: HostProcess,
    coldStartMs: number,
  ) {
    this.#artifact = artifact
    this.runtime = runtime
    this.#host = host
    this.coldStartMs = coldStartMs
  }

  static async open(artifact: Artifact, runtime: RuntimeIdentity): Promise<HostSession> {
    const started = Bun.nanoseconds()
    const host = await HostSession.#load(artifact)
    return new HostSession(artifact, runtime, host, (Bun.nanoseconds() - started) / 1e6)
  }

  static async #load(artifact: Artifact): Promise<HostProcess> {
    const host = await HostProcess.start()
    try {
      await host.request(loadRequest(artifact), LOAD_TIMEOUT_MS)
      return host
    } catch (error) {
      await host[Symbol.asyncDispose]()
      throw error instanceof HostLost
        ? new AkashaError("execution_failed", `loading the implementation ${error.message}`)
        : error
    }
  }

  /** The child, started again if the last call ended it. */
  async #running(): Promise<HostProcess> {
    if (this.#host === undefined) {
      this.#host = await HostSession.#load(this.#artifact)
      if (this.#prepared !== undefined) await this.#host.request(this.#prepared, LOAD_TIMEOUT_MS)
    }
    return this.#host
  }

  async #drop(): Promise<void> {
    const host = this.#host
    this.#host = undefined
    await host?.[Symbol.asyncDispose]()
  }

  async execute({ args, timeoutMs }: ExecutionRequest): Promise<ExecutionResult> {
    const common = {
      runtime: this.runtime,
      platform: PLATFORM,
      artifactHash: this.#artifact.hash,
    }
    const host = await this.#running()
    const started = Bun.nanoseconds()
    try {
      const reply = await host.request({ type: "execute", args }, timeoutMs)
      return { ...reply, ...common, metadata: {} }
    } catch (error) {
      if (!(error instanceof HostLost)) throw error
      await this.#drop()
      return {
        status: error.reason,
        observation: {},
        durationNs: Bun.nanoseconds() - started,
        ...common,
        metadata: error.exitCode === null ? {} : { exitCode: error.exitCode },
      }
    }
  }

  async prepare(inputs: readonly (readonly unknown[])[], copyEachCall: boolean): Promise<void> {
    this.#prepared = { type: "prepare", inputs, copyEachCall }
    await (await this.#running()).request(this.#prepared, LOAD_TIMEOUT_MS)
  }

  async measure({ iterations, timeoutMs }: MeasureRequest): Promise<MeasureResult> {
    return this.#orFail({ type: "measure", iterations }, timeoutMs)
  }

  async allocation(): Promise<number | undefined> {
    // Memory a library takes for itself does not pass through Bun's allocator.
    if (this.#artifact.kind !== "module") return undefined
    return this.#orFail({ type: "allocation" }, LOAD_TIMEOUT_MS)
  }

  async #orFail<T extends HostRequest>(request: T, timeoutMs: number) {
    const host = await this.#running()
    try {
      return await host.request(request, timeoutMs)
    } catch (error) {
      if (!(error instanceof HostLost)) throw error
      await this.#drop()
      throw new AkashaError("execution_failed", `the measurement ${error.message}`)
    }
  }

  async [Symbol.asyncDispose](): Promise<void> {
    await this.#drop()
  }
}

/** `bun` runs TypeScript and JavaScript; `ffi` and `wasm` load a compiled file. */
export class HostAdapter implements RuntimeAdapter {
  readonly id: "bun" | "ffi" | "wasm"

  constructor(id: "bun" | "ffi" | "wasm") {
    this.id = id
  }

  async probe(): Promise<AdapterStatus> {
    return { available: true, version: Bun.version }
  }

  supports({ backend, language }: RuntimeTarget): boolean {
    const isScript = language === "typescript" || language === "javascript"
    return backend === this.id && isScript === (this.id === "bun")
  }

  open(artifact: Artifact): Promise<RuntimeSession> {
    return HostSession.open(artifact, { id: this.id, version: Bun.version })
  }
}
