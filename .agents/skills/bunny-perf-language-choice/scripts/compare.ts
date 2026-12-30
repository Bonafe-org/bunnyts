#!/usr/bin/env bun
/**
 * Compares implementations of one piece of work, each run the way it would be called, and
 * says which to keep. Refuses to time anything until every variant gives the same answer.
 *
 *   bun .agents/skills/bunny-perf-language-choice/scripts/compare.ts <spec.json> [--save <record.json>]
 *
 * The statistics are the lab's (`tools/lab/experiment.ts`, ADR 0003): randomized complete
 * blocks, and an interval for the difference from the baseline in place of a single number.
 */
import { dirname, resolve } from "node:path"
import {
  type ExperimentRecord,
  type Variant,
  printRecord,
  runExperiment,
  writeRecord,
} from "../../../../tools/lab/experiment.ts"

/** A program started for every call, as a native backend is. Its start-up is part of its time. */
interface CommandVariant {
  readonly id: string
  readonly description: string
  readonly command: readonly string[]
  /** A file sent to the program's standard input. */
  readonly stdin?: string
}

/** A function called inside this process, as TypeScript in a running server is. */
interface ModuleVariant {
  readonly id: string
  readonly description: string
  readonly module: string
  readonly export: string
  readonly args?: readonly unknown[]
}

type VariantSpec = CommandVariant | ModuleVariant

export interface CompareSpec {
  readonly id: string
  readonly title: string
  /** Written before the run: what is expected, and why. */
  readonly hypothesis: string
  readonly baseline: string
  readonly variants: readonly VariantSpec[]
  readonly blocks?: number
  readonly warmupTrials?: number
  readonly seed?: number
  /**
   * How answers are compared. Without it the whole output must be equal. With a pattern,
   * the matches are compared, in order unless `sorted` is set: for variants that print the
   * same facts in different shapes.
   */
  readonly parity?: { readonly pattern: string; readonly sorted?: boolean }
  /**
   * The least gain that pays for a second implementation, as a fraction of the baseline.
   * The whole interval has to be past it. Default 0.2.
   */
  readonly minGain?: number
  readonly parameters?: Readonly<Record<string, string | number | boolean>>
}

export interface Verdict {
  readonly keep: string
  readonly reason: string
}

const DEFAULT_MIN_GAIN = 0.2

/** What two answers are compared by. */
export function fingerprint(output: string, parity: CompareSpec["parity"]): string {
  if (parity === undefined) return output.trim()
  const found = [...output.matchAll(new RegExp(parity.pattern, "g"))].map((match) => match[0])
  if (parity.sorted) found.sort()
  return found.join("\n")
}

/**
 * The variant to keep. A challenger replaces the baseline only when the whole interval of
 * its difference is a gain of at least `minGain`; among several, the largest gain wins.
 */
export function verdict(record: ExperimentRecord, baseline: string, minGain: number): Verdict {
  const winners = record.comparisons
    .filter((comparison) => comparison.relativeToBaseline.high <= -minGain)
    .sort((a, b) => a.relativeToBaseline.estimate - b.relativeToBaseline.estimate)
  const best = winners[0]
  const percent = (fraction: number) => `${(Math.abs(fraction) * 100).toFixed(0)}%`
  if (best === undefined) {
    return {
      keep: baseline,
      reason: `no variant is at least ${percent(minGain)} faster than ${baseline} over its whole interval`,
    }
  }
  const { low, high } = best.relativeToBaseline
  return {
    keep: best.variant,
    reason: `${percent(high)} to ${percent(low)} faster than ${baseline}`,
  }
}

function parseSpec(text: string): CompareSpec {
  const spec = JSON.parse(text) as CompareSpec
  const fail = (message: string): never => {
    throw new Error(`spec: ${message}`)
  }
  for (const field of ["id", "title", "hypothesis", "baseline"] as const) {
    if (typeof spec[field] !== "string" || spec[field] === "") fail(`"${field}" is required`)
  }
  if (!Array.isArray(spec.variants) || spec.variants.length < 2) fail("needs two variants or more")
  const ids = spec.variants.map((variant) => variant.id)
  if (new Set(ids).size !== ids.length) fail("variant ids must differ")
  if (!ids.includes(spec.baseline)) fail(`baseline "${spec.baseline}" is not a variant`)
  for (const variant of spec.variants) {
    const isCommand = "command" in variant && Array.isArray(variant.command)
    const isModule = "module" in variant && typeof variant.module === "string"
    if (isCommand === isModule)
      fail(`variant "${variant.id}" needs "command" or "module", not both`)
    if (typeof variant.description !== "string") fail(`variant "${variant.id}" needs a description`)
  }
  return spec
}

type Run = () => Promise<{ ms: number; output: string }>

async function runner(variant: VariantSpec, base: string): Promise<Run> {
  if ("command" in variant) {
    const stdin = variant.stdin === undefined ? undefined : resolve(base, variant.stdin)
    return async () => {
      const started = Bun.nanoseconds()
      const child = Bun.spawn([...variant.command], {
        cwd: base,
        stdin: stdin === undefined ? "ignore" : Bun.file(stdin),
        stdout: "pipe",
        stderr: "pipe",
      })
      // Read as it comes, or a full pipe would stop the program.
      const [output, errors] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
      ])
      const code = await child.exited
      const ms = (Bun.nanoseconds() - started) / 1e6
      if (code !== 0) throw new Error(`${variant.id} ended with ${code}: ${errors.slice(0, 400)}`)
      return { ms, output }
    }
  }
  const loaded = (await import(resolve(base, variant.module))) as Record<string, unknown>
  const call = loaded[variant.export]
  if (typeof call !== "function") {
    throw new Error(`${variant.module} does not export a function "${variant.export}"`)
  }
  return async () => {
    const started = Bun.nanoseconds()
    const result: unknown = await call(...(variant.args ?? []))
    const ms = (Bun.nanoseconds() - started) / 1e6
    return { ms, output: typeof result === "string" ? result : JSON.stringify(result) }
  }
}

export async function compare(
  spec: CompareSpec,
  base: string,
): Promise<{ record: ExperimentRecord; verdict: Verdict }> {
  const runs = new Map<string, Run>()
  for (const variant of spec.variants) runs.set(variant.id, await runner(variant, base))

  // Answers first. A faster wrong answer is not a candidate.
  const expected = fingerprint((await runs.get(spec.baseline)!()).output, spec.parity)
  if (expected === "") throw new Error(`${spec.baseline} gave nothing to compare answers by`)
  const same = (id: string, output: string): void => {
    if (fingerprint(output, spec.parity) !== expected) {
      throw new Error(`${id} does not give the answer ${spec.baseline} gives. Nothing was timed.`)
    }
  }
  for (const [id, run] of runs) same(id, (await run()).output)

  const variants: Variant[] = spec.variants.map((variant) => ({
    id: variant.id,
    description: variant.description,
    trial: async () => {
      const { ms, output } = await runs.get(variant.id)!()
      same(variant.id, output)
      return ms
    },
  }))
  const record = await runExperiment({
    id: spec.id,
    title: spec.title,
    hypothesis: spec.hypothesis,
    unit: "ms",
    baseline: spec.baseline,
    variants,
    blocks: spec.blocks ?? 30,
    warmupTrials: spec.warmupTrials ?? 3,
    seed: spec.seed ?? 20261230,
    parameters: { ...spec.parameters, minGain: spec.minGain ?? DEFAULT_MIN_GAIN },
  })
  return { record, verdict: verdict(record, spec.baseline, spec.minGain ?? DEFAULT_MIN_GAIN) }
}

if (import.meta.main) {
  const [specPath, flag, out] = process.argv.slice(2)
  if (specPath === undefined || (flag !== undefined && (flag !== "--save" || out === undefined))) {
    console.error("usage: compare.ts <spec.json> [--save <record.json>]")
    process.exit(2)
  }
  const path = resolve(specPath)
  const spec = parseSpec(await Bun.file(path).text())
  const result = await compare(spec, dirname(path))
  printRecord(result.record)
  console.log(`keep: ${result.verdict.keep} (${result.verdict.reason})`)
  if (out !== undefined) {
    await writeRecord(result.record, resolve(out))
    console.log(`wrote ${resolve(out)}`)
  }
}
