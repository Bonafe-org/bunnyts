#!/usr/bin/env bun
/**
 * EXP-0002: how often the runner reports a difference between two identical apps.
 *
 * One A/A run proves little: a 95% interval should exclude zero about once in twenty.
 * So this repeats the whole experiment many times and counts.
 */

import { resolve } from "node:path"
import { app, route } from "../../packages/core/src/index.ts"
import { type ExperimentRecord, type Variant, runExperiment } from "./experiment.ts"
import { quantile, seededRandom } from "../../packages/cli/src/stats.ts"

const REPEATS = Number(process.env.LAB_REPEATS ?? 200)
const BLOCKS = Number(process.env.LAB_BLOCKS ?? 40)
const REQUESTS_PER_TRIAL = Number(process.env.LAB_REQUESTS ?? 1_000)
const SEED = Number(process.env.LAB_SEED ?? 20261227)
const URL = "http://localhost/json"

const create = () => app({ routes: [route.get("/json").handle(() => ({ message: "Hello" }))] })

function variant(id: string, target: ReturnType<typeof create>): Variant {
  return {
    id,
    description: "app() with default security",
    trial: async () => {
      const started = Bun.nanoseconds()
      for (let i = 0; i < REQUESTS_PER_TRIAL; i++) await target.fetch(new Request(URL))
      return (Bun.nanoseconds() - started) / REQUESTS_PER_TRIAL
    },
  }
}

const shared = create()
/** `same`: one app under two names. `twins`: two apps built the same way. */
const conditions = {
  same: [variant("a", shared), variant("b", shared)],
  twins: [variant("a", create()), variant("b", create())],
} as const

/** 95% Wilson score interval for a proportion. */
function proportionInterval(hits: number, total: number): { low: number; high: number } {
  const z = 1.96
  const p = hits / total
  const scale = 1 + z ** 2 / total
  const center = (p + z ** 2 / (2 * total)) / scale
  const margin = (z * Math.sqrt((p * (1 - p)) / total + z ** 2 / (4 * total ** 2))) / scale
  return { low: center - margin, high: center + margin }
}

const started = new Date()
const random = seededRandom(SEED)
const outcomes: Record<string, { relative: number; distinguishable: boolean }[]> = {
  same: [],
  twins: [],
}
let last: ExperimentRecord | undefined
for (let repeat = 0; repeat < REPEATS; repeat++) {
  for (const [condition, variants] of Object.entries(conditions)) {
    last = await runExperiment({
      id: "EXP-0002",
      title: "A/A",
      hypothesis: "",
      unit: "ns/request",
      baseline: "a",
      variants,
      blocks: BLOCKS,
      warmupTrials: repeat === 0 ? 20 : 1,
      seed: Math.floor(random() * 2 ** 31),
      parameters: {},
    })
    const comparison = last.comparisons[0]
    if (!comparison) throw new Error("no comparison")
    outcomes[condition]?.push({
      relative: comparison.relativeToBaseline.estimate,
      distinguishable: comparison.distinguishable,
    })
  }
}

const results = Object.entries(outcomes).map(([condition, runs]) => {
  const falsePositives = runs.filter((run) => run.distinguishable).length
  const sizes = runs.map((run) => Math.abs(run.relative))
  return {
    condition,
    runs: runs.length,
    falsePositives,
    rate: falsePositives / runs.length,
    rateInterval: proportionInterval(falsePositives, runs.length),
    medianAbsoluteDifference: quantile(sizes, 0.5),
    p95AbsoluteDifference: quantile(sizes, 0.95),
    relativeDifferences: runs.map((run) => run.relative),
  }
})

const record = {
  id: "EXP-0002",
  title: "False positive rate of the experiment runner on identical apps",
  hypothesis:
    "Comparing identical apps, the 95% interval excludes zero in about 5% of experiments.",
  parameters: { repeats: REPEATS, blocks: BLOCKS, requestsPerTrial: REQUESTS_PER_TRIAL },
  seed: SEED,
  environment: last?.environment,
  startedAt: started.toISOString(),
  durationMs: Date.now() - started.getTime(),
  results,
}

const percent = (value: number) => `${(value * 100).toFixed(1)}%`
for (const result of results) {
  console.log(
    `${result.condition.padEnd(6)} ${result.falsePositives}/${result.runs} false positives = ${percent(result.rate)}` +
      ` [${percent(result.rateInterval.low)}, ${percent(result.rateInterval.high)}]` +
      `, |difference| median ${percent(result.medianAbsoluteDifference)}, p95 ${percent(result.p95AbsoluteDifference)}`,
  )
}
const out = process.env.LAB_OUT
  ? resolve(process.env.LAB_OUT, "EXP-0002.json")
  : resolve(import.meta.dir, "../../docs/experiments/results/EXP-0002.json")
await Bun.write(out, `${JSON.stringify(record, null, 2)}\n`)
console.log(`${record.durationMs} ms, wrote ${out}`)
