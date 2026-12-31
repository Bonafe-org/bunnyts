/**
 * E11 — what starting a process per request costs. See docs/experiments/E11-native-integration.md.
 * Usage: bun experiments/e11-native-integration.ts <directory> <native program> [repeats=15]
 *
 * Sends the same `content.hash` request, for growing numbers of files, to the TypeScript
 * backend and to a native program, and times the native program's start alone. The
 * difference at one file is the most that loading the program into the worker's process
 * (a shared library or WebAssembly) could save per request.
 */
import { realpath } from "node:fs/promises"
import { resolve } from "node:path"
import { type ComputeBackend, ComputeRegistry } from "../../warren-compute/src/backend.ts"
import { NativeBackend } from "../../warren-compute/src/native/runner.ts"
import { TypeScriptBackend } from "../../warren-compute/src/typescript/backend.ts"
import { ComputeRequest, MAX_COMPUTE_OUTPUT_BYTES } from "../src/compute/domain.ts"

const out = (o: unknown): void => void process.stdout.write(`${JSON.stringify(o)}\n`)
const [directory, program, repeatsArg] = process.argv.slice(2)
if (directory === undefined || program === undefined) {
  throw new Error("usage: e11-native-integration.ts <directory> <native program> [repeats]")
}
const root = await realpath(resolve(directory))
const repeats = Number(repeatsArg ?? 15)
const live = (): AbortSignal => new AbortController().signal
const median = (values: number[]): number =>
  Math.round([...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]! * 10) / 10

const native = new NativeBackend({ name: "native", command: [resolve(program)] })
const backends: Record<string, ComputeBackend> = { typescript: new TypeScriptBackend(), native }

const listing = new ComputeRegistry({ backends: [backends["typescript"]!], roots: [root] })
await listing.refresh()
const scan = await listing.execute(
  "e10",
  ComputeRequest.parse({
    schemaVersion: 1,
    capability: "filesystem.scan",
    input: { root },
    limits: { maxResults: 2000, maxOutputBytes: MAX_COMPUTE_OUTPUT_BYTES },
  }),
  live(),
)
const paths = (scan.output["files"] as { path: string; binary: boolean }[])
  .filter((file) => !file.binary)
  .map((file) => file.path)

// Starting the program and reading one line back, with no work asked of it.
const starts: number[] = []
for (let i = 0; i < repeats; i++) {
  const started = performance.now()
  await native.probe()
  starts.push(performance.now() - started)
}
out({ experiment: "E11", measure: "start and describe", medianMs: median(starts) })

for (const count of [1, 10, 100, 1000]) {
  const request = ComputeRequest.parse({
    schemaVersion: 1,
    capability: "content.hash",
    input: { root, paths: paths.slice(0, count) },
    limits: { maxResults: 1000, maxOutputBytes: MAX_COMPUTE_OUTPUT_BYTES },
    deadlineMs: 120_000,
  })
  const row: Record<string, number | string> = {
    experiment: "E11",
    measure: "content.hash",
    files: count,
  }
  for (const [name, backend] of Object.entries(backends)) {
    const registry = new ComputeRegistry({ backends: [backend], roots: [root] })
    await registry.refresh()
    const times: number[] = []
    for (let i = 0; i < repeats + 1; i++) {
      const started = performance.now()
      const result = await registry.execute("e10", request, live())
      if (result.provenance.backend !== name) throw new Error("ran on another backend")
      if (i > 0) times.push(performance.now() - started) // the first call is not counted
    }
    row[`${name}Ms`] = median(times)
  }
  row["nativeMinusTypescriptMs"] =
    Math.round(((row["nativeMs"] as number) - (row["typescriptMs"] as number)) * 10) / 10
  out(row)
}
await native[Symbol.asyncDispose]()
