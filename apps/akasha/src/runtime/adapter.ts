/** What every way of running an implementation has in common. */
import type { Backend, Language, NativeInterface } from "../contracts/index.ts"

export interface RuntimeTarget {
  readonly language: Language
  readonly backend: Backend
}

/** Something ready to run. `hash` identifies its content, whatever path it is at. */
export type Artifact =
  | {
      readonly kind: "module"
      readonly language: Language
      readonly hash: string
      /** The original file. Its imports resolve from here; its text is replaced by `text`. */
      readonly file: string
      readonly text: string
      readonly functionName: string
    }
  | {
      readonly kind: "library"
      readonly language: Language
      readonly hash: string
      readonly backend: "ffi" | "wasm"
      readonly path: string
      readonly interface: NativeInterface
    }
  | {
      readonly kind: "program"
      readonly language: Language
      readonly hash: string
      /** The program and its fixed arguments. Never built from input data. */
      readonly command: readonly string[]
      readonly mode: "persistent" | "per-call"
    }

export interface ExecutionRequest {
  readonly args: readonly unknown[]
  readonly timeoutMs: number
}

/** What a call did that its caller could notice. */
export interface Observation {
  readonly value?: unknown
  readonly error?: { readonly name: string; readonly message: string }
  /** The arguments after the call, when the runtime can see them. */
  readonly argsAfter?: readonly unknown[]
  /** Classes of the objects in the result, which a copy of it would lose. */
  readonly classes?: readonly string[]
  /** Parts of the result that are the very objects passed in: result path to argument path. */
  readonly aliases?: readonly string[]
}

export interface RuntimeIdentity {
  readonly id: string
  readonly version: string
}

export interface ExecutionResult {
  /**
   * `unreadable`: the call returned something that cannot be copied out to compare, such as
   * a function. `crashed` and `timed-out` end the process; the next call starts a new one.
   */
  readonly status: "returned" | "threw" | "timed-out" | "crashed" | "unreadable"
  readonly observation: Observation
  readonly durationNs: number
  readonly runtime: RuntimeIdentity
  readonly platform: string
  readonly artifactHash: string
  /** Details only one backend has, such as an exit code. */
  readonly metadata: Readonly<Record<string, string | number>>
}

export interface MeasureRequest {
  /** Calls in this batch, spread over the prepared inputs. */
  readonly iterations: number
  readonly timeoutMs: number
}

/** Nanoseconds for one call, averaged over a batch. */
export interface MeasureResult {
  readonly callNs: number
  readonly kernelNs?: number
  readonly cpuNs?: number
}

export interface RuntimeSession extends AsyncDisposable {
  readonly runtime: RuntimeIdentity
  /** From starting the process to being able to call the implementation. */
  readonly coldStartMs: number
  execute(request: ExecutionRequest): Promise<ExecutionResult>
  /** Hands over the inputs to measure with, so that sending them is not part of the time. */
  prepare(inputs: readonly (readonly unknown[])[], copyEachCall: boolean): Promise<void>
  measure(request: MeasureRequest): Promise<MeasureResult>
  /** Bytes one call takes from the allocator, or undefined where that cannot be seen. */
  allocation(): Promise<number | undefined>
}

export type AdapterStatus =
  | { readonly available: true; readonly version: string }
  | { readonly available: false; readonly reason: string }

export interface RuntimeAdapter {
  readonly id: string
  probe(): Promise<AdapterStatus>
  supports(target: RuntimeTarget): boolean
  open(artifact: Artifact): Promise<RuntimeSession>
}

export const PLATFORM = `${process.platform}/${process.arch}`
