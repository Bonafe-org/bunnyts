#!/usr/bin/env bun
/**
 * EXP-0009: what the API inside a desktop app costs: time from starting it to its first answer,
 * and the memory it then holds. The size of each program is in the record's parameters.
 */

import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { type Variant, runExperiment } from "./experiment.ts"
import { ROOT, save, timeCommand } from "./save.ts"

const BLOCKS = Number(process.env.LAB_BLOCKS ?? 20)
const SEED = Number(process.env.LAB_SEED ?? 20261227)
const EXAMPLE = join(ROOT, "apps/examples/desktop")
const TOKEN = "t".repeat(64)

const work = await mkdtemp(join(tmpdir(), "bunny-exp-0009-"))
const exe = process.platform === "win32" ? ".exe" : ""

/** The least a sidecar can be: the same protocol on Bun.serve(), without a framework or data. */
const BARE = `const input = Bun.stdin.stream().getReader()
await input.read()
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  routes: { "/notes": () => Response.json([]) },
})
console.log(JSON.stringify({ port: server.port }))
while (!(await input.read()).done);
process.exit(0)
`

async function compile(name: string, entry: string): Promise<string> {
  const out = join(work, name + exe)
  const command = [process.execPath, "compile", "--production", `--outfile=${out}`, entry]
  await timeCommand(command, EXAMPLE)
  return out
}

interface Sample {
  readonly ms: number
  readonly residentMb: number
}

let run = 0

async function launch(program: string): Promise<Sample> {
  const data = join(work, `data-${run++}`)
  await Bun.write(join(data, ".keep"), "")
  const started = Bun.nanoseconds()
  const child = Bun.spawn([program, data], { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
  child.stdin.write(`${TOKEN}\n`)
  await child.stdin.flush()
  const reader = child.stdout.getReader()
  const first = new TextDecoder().decode((await reader.read()).value)
  const { port } = JSON.parse(first.split("\n")[0] ?? "") as { port: number }
  const response = await fetch(`http://127.0.0.1:${port}/notes`, {
    headers: { authorization: `Bearer ${TOKEN}` },
  })
  await response.arrayBuffer()
  const ms = (Bun.nanoseconds() - started) / 1e6
  if (response.status !== 200) throw new Error(`${program} answered ${response.status}`)
  await Bun.sleep(200)
  const residentMb = residentBytes(child.pid) / 2 ** 20
  await child.stdin.end()
  await child.exited
  return { ms, residentMb }
}

function residentBytes(pid: number): number {
  if (process.platform === "win32") {
    const query = `(Get-Process -Id ${pid}).WorkingSet64`
    return Number(Bun.spawnSync(["powershell", "-NoProfile", "-Command", query]).stdout.toString())
  }
  return Number(Bun.spawnSync(["ps", "-o", "rss=", "-p", String(pid)]).stdout.toString()) * 1024
}

try {
  await Bun.write(join(work, "bare.ts"), BARE)
  const programs = {
    bare: await compile("bare", join(work, "bare.ts")),
    template: await compile("template", join(EXAMPLE, "src/sidecar.ts")),
  }
  const sizeMb = (path: string) => Math.round(Bun.file(path).size / 2 ** 20)
  const variants = (measure: keyof Sample): Variant[] => [
    {
      id: "bare",
      description: "Bun.serve() alone, compiled",
      trial: async () => (await launch(programs.bare))[measure],
    },
    {
      id: "template",
      description: "The desktop template's API, with SQLite, compiled",
      trial: async () => (await launch(programs.template))[measure],
    },
  ]
  const common = {
    baseline: "bare",
    blocks: BLOCKS,
    warmupTrials: 2,
    seed: SEED,
    parameters: { bareMb: sizeMb(programs.bare), templateMb: sizeMb(programs.template) },
  }
  await save(
    await runExperiment({
      ...common,
      id: "EXP-0009-start",
      title: "Time from starting the sidecar to its first answer",
      hypothesis: "The template's API answers within 500 ms, under 100 ms more than Bun.serve().",
      unit: "ms",
      variants: variants("ms"),
    }),
  )
  await save(
    await runExperiment({
      ...common,
      id: "EXP-0009-memory",
      title: "Resident memory of the sidecar after its first answer",
      hypothesis: "The template's API holds under 20 MB more than Bun.serve() alone.",
      unit: "MB",
      variants: variants("residentMb"),
    }),
  )
} finally {
  await rm(work, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 })
}
