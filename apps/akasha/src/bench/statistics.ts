/**
 * The statistics of a benchmark: a seeded generator, robust summaries and bootstrap intervals.
 * The same functions as in BunnyTS's `packages/cli/src/stats.ts`, which Akasha does not import to
 * stay independent of it; a test checks that both give the same numbers.
 */
import type { Interval } from "../contracts/index.ts"

/** mulberry32, so that everything drawn at random can be replayed from a seed. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const swap = out[i] as T
    out[i] = out[j] as T
    out[j] = swap
  }
  return out
}

/** Linear-interpolated quantile (the "type 7" definition used by R and NumPy). */
export function quantile(values: readonly number[], q: number): number {
  if (values.length === 0) throw new RangeError("quantile of an empty sample")
  const sorted = [...values].sort((a, b) => a - b)
  const position = (sorted.length - 1) * q
  const lower = Math.floor(position)
  const low = sorted[lower] as number
  const high = sorted[Math.ceil(position)] as number
  return low + (high - low) * (position - lower)
}

export const median = (values: readonly number[]): number => quantile(values, 0.5)

/** A spread that one slow outlier cannot inflate. */
export function medianAbsoluteDeviation(values: readonly number[]): number {
  const center = median(values)
  return median(values.map((value) => Math.abs(value - center)))
}

/** Percentile-bootstrap interval for the median. Give it per-block differences to compare two. */
export function bootstrapMedian(
  values: readonly number[],
  options: { readonly resamples?: number; readonly confidence?: number; readonly seed: number },
): Interval {
  if (values.length < 2) throw new RangeError("bootstrap needs at least two observations")
  const resamples = options.resamples ?? 10_000
  const confidence = options.confidence ?? 0.95
  const random = seededRandom(options.seed)
  const medians = new Array<number>(resamples)
  const draw = new Array<number>(values.length)
  for (let r = 0; r < resamples; r++) {
    for (let i = 0; i < values.length; i++) {
      draw[i] = values[Math.floor(random() * values.length)] as number
    }
    medians[r] = median(draw)
  }
  const tail = (1 - confidence) / 2
  return {
    estimate: median(values),
    low: quantile(medians, tail),
    high: quantile(medians, 1 - tail),
    confidence,
  }
}
