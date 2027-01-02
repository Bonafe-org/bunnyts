/** Calls a C or WebAssembly function with JavaScript numbers, copying arrays to where it can read them. */
import { dlopen, FFIType } from "bun:ffi"
import type { AbiParam, NativeInterface } from "../contracts/index.ts"

type NumberArray = Float64Array | Int32Array
type Raw = (...args: (number | bigint | NumberArray)[]) => number

/** A call whose arguments are already where the implementation reads them. */
export interface PreparedCall {
  call(): number
  /** The arrays as they are now, to see whether the implementation wrote to them. */
  args(): unknown[]
  /** Gives the memory back. Calls prepared later must be released first. */
  release(): void
}

export interface NativeFunction {
  prepare(args: readonly unknown[]): PreparedCall
}

const isArrayParam = (param: AbiParam): boolean => param.endsWith("[]")

function toTyped(param: AbiParam, value: unknown): NumberArray {
  const numbers = value as number[]
  return param === "f64[]" ? Float64Array.from(numbers) : Int32Array.from(numbers)
}

export function openLibrary(path: string, abi: NativeInterface): NativeFunction {
  const { symbols } = dlopen(path, {
    [abi.symbol]: {
      args: abi.params.flatMap((p) =>
        isArrayParam(p) ? [FFIType.ptr, FFIType.u64] : [p === "f64" ? FFIType.f64 : FFIType.i32],
      ),
      returns: abi.returns === "f64" ? FFIType.f64 : FFIType.i32,
    },
  })
  const raw = symbols[abi.symbol] as unknown as Raw
  return {
    prepare(args) {
      const kept: unknown[] = []
      const passed: (number | NumberArray)[] = []
      abi.params.forEach((param, i) => {
        if (!isArrayParam(param)) {
          kept.push(args[i])
          passed.push(args[i] as number)
          return
        }
        const typed = toTyped(param, args[i])
        kept.push(typed)
        // An empty array has no address to give; any valid one will do with a length of 0.
        passed.push(typed.length === 0 ? new Float64Array(1) : typed, typed.length)
      })
      return { call: () => raw(...passed), args: () => kept.map(toPlain), release: () => {} }
    },
  }
}

const toPlain = (value: unknown): unknown =>
  ArrayBuffer.isView(value) ? Array.from(value as NumberArray) : value

interface WasmExports {
  readonly memory: WebAssembly.Memory
  readonly __heap_base?: WebAssembly.Global
  readonly blood_alloc?: (bytes: number, align: number) => number
  readonly blood_free?: (pointer: number, bytes: number) => void
  readonly __wasm_call_ctors?: () => void
}

const PAGE = 65_536

export async function openWasm(path: string, abi: NativeInterface): Promise<NativeFunction> {
  const module = await WebAssembly.compile(await Bun.file(path).arrayBuffer())
  const imports = WebAssembly.Module.imports(module)
  if (imports.length > 0) {
    throw new Error(
      `the module needs ${imports[0]!.module}.${imports[0]!.name}, and gets no imports`,
    )
  }
  const instance = await WebAssembly.instantiate(module)
  const exports = instance.exports as unknown as WasmExports
  const raw = instance.exports[abi.symbol] as Raw | undefined
  if (typeof raw !== "function") throw new Error(`the module does not export ${abi.symbol}`)
  exports.__wasm_call_ctors?.()

  // Blood brings an allocator. Otherwise everything past __heap_base is free, used as a stack.
  const base = (Number(exports.__heap_base?.value ?? 0) + 15) & ~15
  if (exports.blood_alloc === undefined && base === 0) {
    throw new Error(
      "the module exports neither __heap_base nor blood_alloc, so arrays have no place",
    )
  }
  let next = base
  const allocate = (bytes: number): number => {
    if (exports.blood_alloc !== undefined) {
      const pointer = exports.blood_alloc(Math.max(bytes, 16), 16) >>> 0
      if (pointer === 0) throw new Error("the module is out of memory")
      return pointer
    }
    const pointer = next
    next = (next + bytes + 15) & ~15
    const missing = next - exports.memory.buffer.byteLength
    if (missing > 0) exports.memory.grow(Math.ceil(missing / PAGE))
    return pointer
  }

  return {
    prepare(args) {
      const taken: [number, number][] = []
      const views: (() => unknown)[] = []
      const passed: number[] = []
      const before = next
      abi.params.forEach((param, i) => {
        if (!isArrayParam(param)) {
          views.push(() => args[i])
          passed.push(args[i] as number)
          return
        }
        const numbers = args[i] as number[]
        const View = param === "f64[]" ? Float64Array : Int32Array
        const bytes = numbers.length * View.BYTES_PER_ELEMENT
        const pointer = allocate(bytes)
        taken.push([pointer, Math.max(bytes, 16)])
        new View(exports.memory.buffer, pointer, numbers.length).set(numbers)
        views.push(() => Array.from(new View(exports.memory.buffer, pointer, numbers.length)))
        passed.push(pointer, numbers.length)
      })
      return {
        call: () => raw(...passed),
        args: () => views.map((view) => view()),
        release() {
          for (const [pointer, bytes] of taken.splice(0)) exports.blood_free?.(pointer, bytes)
          next = before
        },
      }
    },
  }
}
