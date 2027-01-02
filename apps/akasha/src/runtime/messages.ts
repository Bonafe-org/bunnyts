/** Messages between Akasha and the child process it runs JavaScript, libraries and WebAssembly in. */
import type { NativeInterface } from "../contracts/index.ts"
import type { MeasureResult, Observation } from "./adapter.ts"

export type HostRequest =
  | {
      readonly type: "load-module"
      readonly file: string
      readonly text: string
      readonly loader: "ts" | "tsx" | "js" | "jsx"
      readonly functionName: string
    }
  | {
      readonly type: "load-library"
      readonly backend: "ffi" | "wasm"
      readonly path: string
      readonly interface: NativeInterface
    }
  | { readonly type: "load-experiment"; readonly file: string }
  | {
      readonly type: "generate"
      readonly seed: number
      readonly size: number
      readonly count: number
    }
  | { readonly type: "execute"; readonly args: readonly unknown[] }
  | {
      readonly type: "prepare"
      readonly inputs: readonly (readonly unknown[])[]
      readonly copyEachCall: boolean
    }
  | { readonly type: "measure"; readonly iterations: number }
  | { readonly type: "allocation" }

export interface HostReplies {
  "load-module": null
  "load-library": null
  /** The file's default export without its functions, and whether it makes inputs. */
  "load-experiment": { readonly definition: unknown; readonly makesInputs: boolean }
  generate: readonly (readonly unknown[])[]
  execute: {
    readonly status: "returned" | "threw" | "unreadable"
    readonly observation: Observation
    readonly durationNs: number
  }
  prepare: null
  measure: MeasureResult
  allocation: number | undefined
}

export type Envelope = { readonly id: number; readonly request: HostRequest }
export type Reply =
  | { readonly id: number; readonly ok: true; readonly value: unknown }
  | { readonly id: number; readonly ok: false; readonly message: string }
export type HostMessage = Reply | { readonly ready: true }
