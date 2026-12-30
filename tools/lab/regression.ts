#!/usr/bin/env bun
/**
 * Fails when this tree's core is clearly slower than another commit's, measured side by side on
 * the same machine. `bun run bench:regression [commit]`, by default the merge base with main.
 */

import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { bootstrapMedian, median, seededRandom, shuffled } from "../../packages/cli/src/stats.ts"
import { ROOT } from "./save.ts"

const BLOCKS = Number(process.env.LAB_BLOCKS ?? 40)
const SEED = Number(process.env.LAB_SEED ?? 20261230)
/** The slowdown the whole interval must be above to fail. Smaller ones are only printed. */
const LIMIT = Number(process.env.LAB_LIMIT ?? 0.1)
const CONFIDENCE = 0.99

/** Prints nanoseconds per request for each workload. Runs in a process of its own. */
const PROBE = `
const { Bunny, createError, route } = await import(process.argv[2])
const pass = ({ next }) => next()
const note = { "~standard": { version: 1, vendor: "lab", validate: (value) => ({ value }) } }
const a = new Bunny()
  .get("/json", () => ({ message: "Hello, World!" }))
  .get("/users/:id/posts/:postId", ({ params }) => ({ id: params.id, postId: params.postId }))
  .get("/conflict", () => { throw createError({ status: 409, message: "taken" }) })
  .use([
    route.get("/mw").use(pass).use(pass).use(pass).handle(() => ({ ok: true })),
    route.post("/notes").body(note).handle(({ body }) => ({ ok: true, note: body })),
  ])
const post = { method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ id: 42, title: "Hello", tags: ["bun", "http", "lab"] }) }
const workloads = {
  json: ["/json", undefined, 200],
  params: ["/users/42/posts/99", undefined, 200],
  middleware: ["/mw", undefined, 200],
  body: ["/notes", post, 200],
  error: ["/conflict", undefined, 409],
}
async function batch([path, init, status], n) {
  const started = Bun.nanoseconds()
  for (let i = 0; i < n; i++) {
    const response = await a.fetch(new Request("http://localhost" + path, init))
    if (response.status !== status) throw new Error(path + " answered " + response.status)
  }
  return (Bun.nanoseconds() - started) / n
}
const result = {}
for (const workload of Object.values(workloads)) await batch(workload, 4000)
// Other programs only ever add time, so the fastest batch is the one they disturbed least.
for (let round = 0; round < 8; round++) {
  for (const [id, workload] of Object.entries(workloads)) {
    result[id] = Math.min(result[id] ?? Infinity, await batch(workload, 2000))
  }
}
console.log(JSON.stringify(result))
`

function git(...args: string[]): string {
  const result = Bun.spawnSync(["git", ...args], { cwd: ROOT })
  if (result.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${result.stderr.toString()}`)
  return result.stdout.toString().trim()
}

export interface Verdict {
  readonly workload: string
  readonly baselineNs: number
  readonly low: number
  readonly estimate: number
  readonly high: number
  readonly slower: boolean
}

/** Compares two series measured in pairs. Slower means that the whole interval is above `limit`. */
export function judge(
  workload: string,
  before: readonly number[],
  after: readonly number[],
  limit: number,
): Verdict {
  const ratios = after.map((value, i) => value / (before[i] as number) - 1)
  const { estimate, low, high } = bootstrapMedian(ratios, { seed: SEED, confidence: CONFIDENCE })
  return { workload, baselineNs: median(before), low, estimate, high, slower: low > limit }
}

async function main(): Promise<number> {
  const base = git("rev-parse", process.argv[2] ?? git("merge-base", "HEAD", "origin/main"))
  const folder = await mkdtemp(join(tmpdir(), "bunny-regression-"))
  const tree = join(folder, "base")
  try {
    git("worktree", "add", "--detach", tree, base)
    const probe = join(folder, "probe.js")
    await Bun.write(probe, PROBE)
    const measure = async (root: string): Promise<Record<string, number>> => {
      const entry = Bun.pathToFileURL(join(root, "packages/core/src/index.ts")).href
      const child = Bun.spawn([process.execPath, probe, entry], {
        stdout: "pipe",
        stderr: "inherit",
      })
      const output = await new Response(child.stdout).text()
      if ((await child.exited) !== 0) throw new Error(`the measurement of ${root} failed`)
      return JSON.parse(output)
    }

    // A process per measurement: the JIT can settle differently in each, which would bias a pair
    // of long-lived ones in the same direction for the whole run.
    const random = seededRandom(SEED)
    const before: Record<string, number>[] = []
    const after: Record<string, number>[] = []
    for (let block = 0; block < BLOCKS; block++) {
      for (const side of shuffled(["before", "after"], random)) {
        if (side === "before") before.push(await measure(tree))
        else after.push(await measure(ROOT))
      }
    }

    const verdicts = Object.keys(before[0] ?? {}).map((workload) =>
      judge(
        workload,
        before.map((block) => block[workload] as number),
        after.map((block) => block[workload] as number),
        LIMIT,
      ),
    )
    console.log(`core against ${base.slice(0, 7)}, ${BLOCKS} pairs, ${CONFIDENCE * 100}% intervals`)
    const percent = (value: number) => `${value >= 0 ? "+" : ""}${(value * 100).toFixed(1)}%`
    for (const v of verdicts) {
      console.log(
        `  ${v.workload.padEnd(11)} ${v.baselineNs.toFixed(0).padStart(6)} ns  ${percent(v.estimate)}` +
          ` [${percent(v.low)}, ${percent(v.high)}]${v.slower ? "  SLOWER" : ""}`,
      )
    }
    const slower = verdicts.filter((v) => v.slower)
    if (slower.length === 0) return 0
    console.error(
      `slower by more than ${LIMIT * 100}%: ${slower.map((v) => v.workload).join(", ")}. ` +
        "If it is worth it, say so in the pull request and raise LAB_LIMIT for it.",
    )
    return 1
  } finally {
    Bun.spawnSync(["git", "worktree", "remove", "--force", tree], { cwd: ROOT })
    await rm(folder, { recursive: true, force: true, maxRetries: 10 })
  }
}

if (import.meta.main) process.exit(await main())
