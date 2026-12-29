/**
 * E8 — compute workloads per backend. See docs/experiments/E8-compute-backends.md.
 * Usage: bun experiments/e8-compute-backends.ts <directory> [warm=10] [native program]
 *
 * Every case runs in a process of its own, so "cold" is a first call in a fresh process
 * and the peak memory belongs to that case alone. Needs neither PostgreSQL nor NATS.
 */
import { realpath } from "node:fs/promises"
import { resolve } from "node:path"
import { type ComputeBackend, ComputeRegistry } from "../../warren-compute/src/backend.ts"
import { NativeBackend } from "../../warren-compute/src/native/runner.ts"
import { TypeScriptBackend } from "../../warren-compute/src/typescript/backend.ts"
import {
  ComputeFailure,
  ComputeRequest,
  type ComputeResult,
  MAX_COMPUTE_OUTPUT_BYTES,
  MAX_COMPUTE_RESULTS,
} from "../src/compute/domain.ts"

const out = (o: unknown): void => void process.stdout.write(`${JSON.stringify(o)}\n`)

const LIMITS = { maxResults: MAX_COMPUTE_RESULTS, maxOutputBytes: MAX_COMPUTE_OUTPUT_BYTES }

interface Measured {
  /** What the case counts: files listed, files hashed, files read, entries reported. */
  readonly items: number
  readonly unit: string
  readonly truncated: boolean
  readonly detail: Record<string, number>
}

type Execute = (capability: string, input: Record<string, unknown>) => Promise<ComputeResult>

/** Every page of a scan, as a caller that wants the whole listing would ask for them. */
async function scanAll(
  execute: Execute,
  root: string,
): Promise<{ paths: string[]; pages: number }> {
  const paths: string[] = []
  let cursor: string | undefined
  let pages = 0
  do {
    const { output } = await execute("filesystem.scan", {
      root,
      ...(cursor === undefined ? {} : { cursor }),
    })
    for (const file of output["files"] as { path: string }[]) paths.push(file.path)
    cursor = output["nextCursor"] as string | undefined
    pages++
  } while (cursor !== undefined)
  return { paths, pages }
}

/** The requests are fixed by the directory alone, so each backend gets identical ones. */
const CASES: Record<
  string,
  (execute: Execute, root: string, paths: string[]) => Promise<Measured>
> = {
  "filesystem.scan": async (execute, root) => {
    const { paths, pages } = await scanAll(execute, root)
    return { items: paths.length, unit: "files", truncated: false, detail: { pages } }
  },
  "content.hash": async (execute, root, paths) => {
    const { output, truncated } = await execute("content.hash", {
      root,
      paths: paths.slice(0, 1000),
    })
    const files = output["files"] as { bytes?: number }[]
    const bytes = files.reduce((sum, file) => sum + (file.bytes ?? 0), 0)
    return { items: files.length, unit: "files", truncated, detail: { bytes } }
  },
  "code.search literal": async (execute, root) => search(execute, root, "resolveInside", "literal"),
  "code.search regex": async (execute, root) =>
    search(execute, root, "resolve[A-Z]\\w+\\(", "regex"),
  "repository.diff": async (execute, root) => {
    const { output, truncated } = await execute("repository.diff", { root })
    const entries = (output["entries"] as unknown[]).length
    return { items: entries, unit: "entries", truncated, detail: {} }
  },
}

async function search(
  execute: Execute,
  root: string,
  query: string,
  mode: string,
): Promise<Measured> {
  const { output, truncated } = await execute("code.search", {
    root,
    query,
    mode,
    maxMatchesPerFile: 5,
  })
  return {
    items: output["filesSearched"] as number,
    unit: "files",
    truncated,
    detail: {
      matches: (output["matches"] as unknown[]).length,
      filesSkipped: output["filesSkipped"] as number,
    },
  }
}

function backendFor(name: string, native: string | undefined): ComputeBackend {
  if (name === "typescript") return new TypeScriptBackend()
  if (native === undefined) throw new Error("no native program given")
  return new NativeBackend({ name: "native", command: [native] })
}

/** One backend, one case: a first call, then `warm` more, one line each. */
async function runCase(
  backendName: string,
  caseName: string,
  directory: string,
  warm: number,
  native: string | undefined,
): Promise<void> {
  const root = await realpath(directory)
  const backend = backendFor(backendName, native)
  const registry = new ComputeRegistry({ backends: [backend], roots: [root] })
  await registry.refresh()
  const capability = caseName.split(" ")[0]!
  const base = { experiment: "E8", backend: backendName, case: caseName }
  if (!registry.capabilities().includes(capability)) {
    out({ ...base, skipped: "the backend does not offer this capability" })
    return
  }
  const execute: Execute = (name, input) =>
    registry.execute(
      "e8",
      ComputeRequest.parse({
        schemaVersion: 1,
        capability: name,
        input,
        deadlineMs: 600_000,
        limits: LIMITS,
      }),
      new AbortController().signal,
    )

  // The paths to hash come from the TypeScript listing whatever backend is measured, and
  // before the clock starts, so the hashing case is not also a scanning case.
  const lister = new ComputeRegistry({ backends: [new TypeScriptBackend()], roots: [root] })
  await lister.refresh()
  const paths =
    caseName === "content.hash"
      ? (
          await scanAll(
            (name, input) =>
              lister.execute(
                "e8",
                ComputeRequest.parse({ schemaVersion: 1, capability: name, input, limits: LIMITS }),
                new AbortController().signal,
              ),
            root,
          )
        ).paths
      : []

  for (let rep = 0; rep <= warm; rep++) {
    const started = performance.now()
    try {
      const measured = await CASES[caseName]!(execute, root, paths)
      const ms = performance.now() - started
      out({
        ...base,
        phase: rep === 0 ? "cold" : "warm",
        rep,
        ms: Math.round(ms * 10) / 10,
        items: measured.items,
        unit: measured.unit,
        itemsPerSecond: Math.round(measured.items / (ms / 1000)),
        truncated: measured.truncated,
        ...measured.detail,
        // Of this process. A native program runs in its own, which this does not see.
        peakRssMb: Math.round((process.resourceUsage().maxRSS / 1024) * 10) / 10,
      })
    } catch (err) {
      const code = err instanceof ComputeFailure ? err.code : "error"
      out({ ...base, phase: rep === 0 ? "cold" : "warm", rep, failed: code })
      return
    }
  }
  if (backend instanceof NativeBackend) await backend[Symbol.asyncDispose]()
}

const args = process.argv.slice(2)
if (args[0] === "--case") {
  const [, backendName, caseName, directory, warm, native] = args
  await runCase(
    backendName!,
    caseName!,
    directory!,
    Number(warm),
    native === "" ? undefined : native,
  )
} else {
  const [directory, warm = "10", native] = args
  if (directory === undefined) {
    console.error(
      "usage: bun experiments/e8-compute-backends.ts <directory> [warm=10] [native program]",
    )
    process.exit(2)
  }
  const backends = ["typescript", ...(native === undefined ? [] : ["native"])]
  for (const caseName of Object.keys(CASES)) {
    for (const backendName of backends) {
      const child = Bun.spawn(
        [
          process.execPath,
          import.meta.path,
          "--case",
          backendName,
          caseName,
          resolve(directory),
          warm,
          native === undefined ? "" : resolve(native),
        ],
        { stdout: "inherit", stderr: "inherit" },
      )
      if ((await child.exited) !== 0) process.exit(1)
    }
  }
}
