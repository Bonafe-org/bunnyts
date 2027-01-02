/**
 * The child process that runs implementations. It is started with an almost empty environment,
 * loads one implementation and answers requests about it. It imports nothing that is not needed
 * for that, because its start is part of what is measured.
 */
import { memoryUsage } from "bun:jsc"
import type { MeasureResult } from "./adapter.ts"
import type { Envelope, HostMessage, HostRequest } from "./messages.ts"
import { type NativeFunction, openLibrary, openWasm } from "./native-call.ts"
import { describeResult, indexArguments } from "./observe.ts"

type AnyFunction = (...args: unknown[]) => unknown

interface Loaded {
  /** What a caller would write. For a library this includes moving the arguments across. */
  readonly call: AnyFunction
  readonly native?: NativeFunction
}

/** The export added to a module under test, so that it need not export the function itself. */
const TARGET = "__akashaTarget"

let loaded: Loaded | undefined
let makeInputs: ((random: () => number, size: number) => unknown[]) | undefined
let inputs: unknown[][] = []
let copyEachCall = false
/** Results are stored here so that the engine cannot drop the calls that made them. */
const sink: unknown[] = new Array(16).fill(undefined)

/** mulberry32, as in `bench/statistics.ts`; repeated here to keep this process small. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const isPromise = (value: unknown): value is Promise<unknown> =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as Promise<unknown>).then === "function"

function current(): Loaded {
  if (loaded === undefined) throw new Error("nothing is loaded")
  return loaded
}

async function execute(args: readonly unknown[]): Promise<unknown> {
  const { call, native } = current()
  const given = [...args]
  const index = indexArguments(given)
  const started = Bun.nanoseconds()
  try {
    if (native !== undefined) {
      const prepared = native.prepare(given)
      const value = prepared.call()
      const durationNs = Bun.nanoseconds() - started
      const argsAfter = prepared.args()
      prepared.release()
      return { status: "returned", observation: { value, argsAfter }, durationNs }
    }
    let value = call(...given)
    if (isPromise(value)) value = await value
    const durationNs = Bun.nanoseconds() - started
    return {
      status: "returned",
      observation: { value, argsAfter: given, ...describeResult(value, index) },
      durationNs,
    }
  } catch (thrown) {
    const durationNs = Bun.nanoseconds() - started
    const error =
      thrown instanceof Error
        ? { name: thrown.name, message: thrown.message }
        : { name: "thrown value", message: String(thrown) }
    return { status: "threw", observation: { error, argsAfter: given }, durationNs }
  }
}

/** Runs `calls` calls and gives the nanoseconds they took, without making their inputs. */
async function time(calls: number, call: AnyFunction): Promise<number> {
  const pool = inputs
  const size = pool.length
  const given = copyEachCall
    ? Array.from({ length: calls }, (_, i) => structuredClone(pool[i % size]!))
    : undefined
  const first = call(...structuredClone(pool[0]!))
  if (isPromise(first)) {
    await first
    const started = Bun.nanoseconds()
    for (let i = 0; i < calls; i++) sink[i & 15] = await call(...(given?.[i] ?? pool[i % size]!))
    return Bun.nanoseconds() - started
  }
  const started = Bun.nanoseconds()
  if (given === undefined) for (let i = 0; i < calls; i++) sink[i & 15] = call(...pool[i % size]!)
  else for (let i = 0; i < calls; i++) sink[i & 15] = call(...given[i]!)
  return Bun.nanoseconds() - started
}

async function measure(iterations: number): Promise<MeasureResult> {
  const { call, native } = current()
  if (inputs.length === 0) throw new Error("there are no inputs to measure with")
  Bun.gc(true)
  const cpuBefore = process.cpuUsage()
  const total = await time(iterations, call)
  const cpu = process.cpuUsage(cpuBefore)
  const result: MeasureResult = {
    callNs: total / iterations,
    cpuNs: ((cpu.user + cpu.system) * 1000) / iterations,
  }
  if (native === undefined) return result
  const prepared = inputs.map((args) => native.prepare(args))
  const started = Bun.nanoseconds()
  for (let i = 0; i < iterations; i++) sink[i & 15] = prepared[i % prepared.length]!.call()
  const kernelNs = (Bun.nanoseconds() - started) / iterations
  for (const one of prepared.reverse()) one.release()
  return { ...result, kernelNs }
}

/**
 * How much the allocator hands out for one call. Blocks freed earlier are used again, and a
 * collection can run in between: both make a try too small, never too large. So several batch
 * sizes are tried, and the largest of their medians is the estimate.
 */
async function allocation(): Promise<number> {
  const deadline = Bun.nanoseconds() + 1.5e9
  let best = 0
  for (const calls of [2, 10, 50, 250, 1000]) {
    const tries: number[] = []
    for (let i = 0; i < 5 && Bun.nanoseconds() < deadline; i++) {
      Bun.gc(true)
      const before = memoryUsage().current
      await time(calls, current().call)
      tries.push((memoryUsage().current - before) / calls)
    }
    // A size that ran out of time says less than the smaller ones that did not.
    if (tries.length < 3 && best > 0) break
    best = Math.max(best, tries.sort((a, b) => a - b)[tries.length >> 1] ?? 0)
  }
  return Math.round(best)
}

async function loadExperiment(file: string): Promise<unknown> {
  const module = (await import(file)) as { default?: Record<string, unknown> }
  const definition = module.default
  if (typeof definition !== "object" || definition === null) {
    throw new Error("the experiment file has no default export")
  }
  if (typeof definition["inputs"] === "function") {
    makeInputs = definition["inputs"] as typeof makeInputs
  }
  return {
    definition: JSON.parse(JSON.stringify(definition)),
    makesInputs: makeInputs !== undefined,
  }
}

async function handle(request: HostRequest): Promise<unknown> {
  switch (request.type) {
    case "load-module": {
      const { file, text, loader, functionName } = request
      Bun.plugin({
        name: "akasha-candidate",
        setup(build) {
          build.onLoad({ filter: exactly(file) }, () => ({
            contents: `${text}\nexport { ${functionName} as ${TARGET} }\n`,
            loader,
          }))
        },
      })
      const module = (await import(file)) as Record<string, unknown>
      const target = module[TARGET]
      if (typeof target !== "function") throw new Error(`${functionName} is not a function`)
      loaded = { call: target as AnyFunction }
      return null
    }
    case "load-library": {
      const { path, interface: abi } = request
      const native = request.backend === "ffi" ? openLibrary(path, abi) : await openWasm(path, abi)
      loaded = {
        native,
        call: (...args) => {
          const prepared = native.prepare(args)
          const value = prepared.call()
          prepared.release()
          return value
        },
      }
      return null
    }
    case "load-experiment":
      return loadExperiment(request.file)
    case "generate": {
      const make = makeInputs
      if (make === undefined) throw new Error("the experiment file makes no inputs")
      const random = seededRandom(request.seed)
      return Array.from({ length: request.count }, () => {
        const args = make(random, request.size)
        if (!Array.isArray(args)) throw new Error("inputs must return the array of arguments")
        return args
      })
    }
    case "execute":
      return execute(request.args)
    case "prepare":
      inputs = request.inputs.map((args) => [...args])
      copyEachCall = request.copyEachCall
      return null
    case "measure":
      return measure(request.iterations)
    case "allocation":
      return allocation()
  }
}

const exactly = (path: string): RegExp =>
  new RegExp(
    `^${path.replaceAll(/[.*+?^${}()|[\]\\/]/g, (c) => (c === "/" || c === "\\" ? "[\\\\/]" : `\\${c}`))}$`,
    process.platform === "win32" ? "i" : "",
  )

const send = (message: HostMessage): void => void process.send!(message)

process.on("message", async ({ id, request }: Envelope) => {
  try {
    const value = await handle(request)
    try {
      send({ id, ok: true, value })
    } catch {
      // Only the result of a call can be something that does not survive being copied.
      const unreadable = { status: "unreadable", observation: {}, durationNs: 0 }
      if (request.type === "execute") send({ id, ok: true, value: unreadable })
      else throw new Error("the reply cannot be sent")
    }
  } catch (error) {
    send({ id, ok: false, message: error instanceof Error ? error.message : String(error) })
  }
})
process.on("disconnect", () => process.exit(0))

send({ ready: true })
