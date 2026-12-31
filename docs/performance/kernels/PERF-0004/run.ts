#!/usr/bin/env bun
/**
 * PERF-0004 and PERF-0005: `bunny compress` over a folder of built assets, one file after
 * another (`before-compress.ts`, the code as it was) and sixteen at once (the code as it is).
 *
 *   bun docs/performance/kernels/PERF-0004/run.ts <assets> <fresh|read> [record.json]
 *
 * `compare.ts` times a whole call, and here each trial needs a folder with nothing
 * compressed yet, prepared outside the clock. So this calls the lab directly; the design
 * and the statistics are the same (ADR 0003).
 *
 * - `fresh`: the folder is copied anew before every trial, as a build leaves it: nothing
 *   has opened the files yet. On Windows the first open of a new file is slow.
 * - `read`: only the compressed copies are deleted before a trial; the sources were read before.
 */
import { createHash } from "node:crypto"
import { cp, mkdtemp, readFile, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, relative, resolve } from "node:path"
import { compressDir as after } from "../../../../packages/cli/src/commands/compress.ts"
import { printRecord, runExperiment, writeRecord } from "../../../../tools/lab/experiment.ts"
import { compressDir as before } from "./before-compress.ts"

const [assets, scenario, out] = process.argv.slice(2)
if (assets === undefined || (scenario !== "fresh" && scenario !== "read")) {
  console.error("usage: run.ts <assets> <fresh|read> [record.json]")
  process.exit(2)
}
const source = resolve(assets)
const work = await mkdtemp(join(tmpdir(), "perf-0004-"))
const copy = join(work, "assets")

async function files(dir: string): Promise<string[]> {
  const found: string[] = []
  for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) found.push(join(entry.parentPath, entry.name))
  }
  return found.sort()
}
const isCopy = (path: string): boolean => /\.(zst|br|gz)$/.test(path)

async function prepare(): Promise<void> {
  if (scenario === "fresh") {
    await rm(copy, { recursive: true, force: true })
    await cp(source, copy, { recursive: true })
    return
  }
  for (const path of await files(copy)) if (isCopy(path)) await rm(path)
}

/** The report and every byte written, as one line. */
async function answer(run: typeof after): Promise<string> {
  await rm(copy, { recursive: true, force: true })
  await cp(source, copy, { recursive: true })
  const result = await run(copy)
  const hash = createHash("sha256")
  for (const path of await files(copy)) {
    if (isCopy(path)) hash.update(relative(copy, path)).update(await readFile(path))
  }
  return `${JSON.stringify(result)} ${hash.digest("hex")}`
}

try {
  const expected = await answer(before)
  if ((await answer(after)) !== expected) throw new Error("the answers differ. Nothing was timed.")
  const sources = (await files(source)).filter((path) => !isCopy(path))
  const trial = (run: typeof after) => async (): Promise<number> => {
    await prepare()
    const started = Bun.nanoseconds()
    await run(copy)
    return (Bun.nanoseconds() - started) / 1e6
  }
  const fresh = scenario === "fresh"
  const record = await runExperiment({
    id: fresh ? "PERF-0004" : "PERF-0005",
    title: `bunny compress, ${fresh ? "files nothing has opened yet" : "files already read once"}: one at a time, or sixteen at once`,
    hypothesis: fresh
      ? "Read alone is about 1.4 s of 1.7 s for 90 new files on this machine (about 15 ms for the first open of each), and the three encoders are 0.15 s on the main thread. With sixteen files in flight and the encoders on the thread pool, the run should take well under half the time and write the same bytes."
      : "With the sources already read, the three encoders (about 145 ms) and the 270 writes (about 70 ms) are most of 0.3 s. Sixteen files at once, encoders on the thread pool, should take well under half the time and write the same bytes.",
    unit: "ms",
    baseline: "one-at-a-time",
    variants: [
      {
        id: "one-at-a-time",
        description: "The code before: sequential, synchronous encoders",
        trial: trial(before),
      },
      {
        id: "sixteen-at-once",
        description: "Sixteen files in flight, asynchronous encoders",
        trial: trial(after),
      },
    ],
    blocks: 20,
    warmupTrials: 2,
    seed: 20261230,
    parameters: { files: sources.length, scenario, minGain: 0.2 },
  })
  printRecord(record)
  if (out !== undefined) {
    await writeRecord(record, resolve(out))
    console.log(`wrote ${resolve(out)}`)
  }
} finally {
  await rm(work, { recursive: true, force: true })
}
