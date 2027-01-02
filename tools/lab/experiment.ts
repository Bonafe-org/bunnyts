/** Runs a lab experiment as randomized complete blocks and writes an auditable JSON record. */

import { mkdir } from "node:fs/promises"
import { cpus, totalmem } from "node:os"
import { dirname } from "node:path"
import {
  type Interval,
  bootstrapMedian,
  median,
  medianAbsoluteDeviation,
  quantile,
  seededRandom,
  shuffled,
} from "../../packages/cli/src/stats.ts"

export interface Variant {
  readonly id: string
  readonly description: string
  /**
   * Runs one trial and returns its measurement, in the experiment's unit. The variants of a block
   * get the same number, to draw the same random input from. Warm-up trials get negative numbers.
   */
  readonly trial: (block: number) => Promise<number>
}

export interface ExperimentDefinition {
  readonly id: string
  readonly title: string
  readonly hypothesis: string
  readonly unit: string
  /** The variant every other variant is compared against. */
  readonly baseline: string
  readonly variants: readonly Variant[]
  readonly blocks: number
  readonly warmupTrials: number
  readonly seed: number
  /** Anything else needed to reproduce the run: workload sizes, routes, flags. */
  readonly parameters: Readonly<Record<string, string | number | boolean>>
}

export interface VariantSummary {
  readonly id: string
  readonly description: string
  readonly median: number
  readonly medianAbsoluteDeviation: number
  readonly p05: number
  readonly p95: number
  readonly samples: readonly number[]
}

export interface Comparison {
  readonly variant: string
  readonly baseline: string
  /** Interval for the median of per-block (variant − baseline) differences. */
  readonly difference: Interval
  readonly relativeToBaseline: Interval
  /** True when the interval for the difference excludes zero. */
  readonly distinguishable: boolean
}

export interface ExperimentRecord {
  readonly id: string
  readonly title: string
  readonly hypothesis: string
  readonly unit: string
  readonly design: "randomized-complete-block"
  readonly blocks: number
  readonly warmupTrials: number
  readonly seed: number
  readonly parameters: Readonly<Record<string, string | number | boolean>>
  readonly environment: Readonly<Record<string, string | number>>
  readonly startedAt: string
  readonly durationMs: number
  /** Variant order actually executed in each block, so the run can be audited. */
  readonly order: readonly (readonly string[])[]
  readonly variants: readonly VariantSummary[]
  readonly comparisons: readonly Comparison[]
}

async function gitCommit(): Promise<string> {
  const proc = Bun.spawn(["git", "rev-parse", "HEAD"], { stdout: "pipe", stderr: "ignore" })
  const text = (await new Response(proc.stdout).text()).trim()
  const dirty = Bun.spawn(["git", "status", "--porcelain"], { stdout: "pipe", stderr: "ignore" })
  const changes = (await new Response(dirty.stdout).text()).trim()
  return changes ? `${text}+dirty` : text
}

async function describeEnvironment(): Promise<Record<string, string | number>> {
  return {
    bun: Bun.version,
    bunRevision: Bun.revision,
    platform: `${process.platform}/${process.arch}`,
    cpuModel: cpus()[0]?.model.trim() ?? "unknown",
    logicalCpus: cpus().length,
    memoryGb: Math.round(totalmem() / 2 ** 30),
    commit: await gitCommit(),
  }
}

/**
 * Every block runs each variant once, in an order drawn from the seed. Comparing variants inside
 * a block cancels drift that affects the whole machine (thermal state, a background process),
 * which running one variant to completion and then the next would attribute to the variant.
 */
export async function runExperiment(definition: ExperimentDefinition): Promise<ExperimentRecord> {
  if (!definition.variants.some((variant) => variant.id === definition.baseline)) {
    throw new Error(`baseline "${definition.baseline}" is not one of the variants`)
  }
  const startedAt = new Date()
  const started = Bun.nanoseconds()
  const random = seededRandom(definition.seed)

  for (let i = 0; i < definition.warmupTrials; i++) {
    for (const variant of definition.variants) await variant.trial(-1 - i)
  }

  const samples = new Map<string, number[]>(
    definition.variants.map((variant) => [variant.id, [] as number[]]),
  )
  const order: string[][] = []
  for (let block = 0; block < definition.blocks; block++) {
    const sequence = shuffled(definition.variants, random)
    order.push(sequence.map((variant) => variant.id))
    for (const variant of sequence) {
      samples.get(variant.id)?.push(await variant.trial(block))
    }
  }

  const baseline = samples.get(definition.baseline) as number[]
  const baselineMedian = median(baseline)
  const comparisons: Comparison[] = []
  for (const variant of definition.variants) {
    if (variant.id === definition.baseline) continue
    const values = samples.get(variant.id) as number[]
    const differences = values.map((value, block) => value - (baseline[block] as number))
    const difference = bootstrapMedian(differences, { seed: definition.seed + 1 })
    comparisons.push({
      variant: variant.id,
      baseline: definition.baseline,
      difference,
      relativeToBaseline: {
        estimate: difference.estimate / baselineMedian,
        low: difference.low / baselineMedian,
        high: difference.high / baselineMedian,
        confidence: difference.confidence,
      },
      distinguishable: difference.low > 0 || difference.high < 0,
    })
  }

  return {
    id: definition.id,
    title: definition.title,
    hypothesis: definition.hypothesis,
    unit: definition.unit,
    design: "randomized-complete-block",
    blocks: definition.blocks,
    warmupTrials: definition.warmupTrials,
    seed: definition.seed,
    parameters: definition.parameters,
    environment: await describeEnvironment(),
    startedAt: startedAt.toISOString(),
    durationMs: Math.round((Bun.nanoseconds() - started) / 1e6),
    order,
    variants: definition.variants.map((variant) => {
      const values = samples.get(variant.id) as number[]
      return {
        id: variant.id,
        description: variant.description,
        median: median(values),
        medianAbsoluteDeviation: medianAbsoluteDeviation(values),
        p05: quantile(values, 0.05),
        p95: quantile(values, 0.95),
        samples: values,
      }
    }),
    comparisons,
  }
}

export async function writeRecord(record: ExperimentRecord, path: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  await Bun.write(path, `${JSON.stringify(record, null, 2)}\n`)
}

export function printRecord(record: ExperimentRecord): void {
  const format = (value: number) => value.toFixed(1)
  console.log(`${record.id} — ${record.title}`)
  console.log(`${record.blocks} blocks, seed ${record.seed}, ${record.environment.commit}`)
  for (const variant of record.variants) {
    console.log(
      `  ${variant.id.padEnd(12)} median ${format(variant.median)} ${record.unit}` +
        `  (MAD ${format(variant.medianAbsoluteDeviation)}, p05 ${format(variant.p05)}, p95 ${format(variant.p95)})`,
    )
  }
  for (const comparison of record.comparisons) {
    const { difference, relativeToBaseline } = comparison
    console.log(
      `  ${comparison.variant} − ${comparison.baseline}: ${format(difference.estimate)} ${record.unit}` +
        ` [${format(difference.low)}, ${format(difference.high)}] at ${difference.confidence * 100}%` +
        `, ${(relativeToBaseline.estimate * 100).toFixed(1)}%` +
        ` [${(relativeToBaseline.low * 100).toFixed(1)}%, ${(relativeToBaseline.high * 100).toFixed(1)}%]` +
        (comparison.distinguishable ? "" : " — not distinguishable from zero"),
    )
  }
}
