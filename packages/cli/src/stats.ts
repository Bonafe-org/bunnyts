/** Statistics for `bunny bench` and the experiments in tools/lab: robust summaries, a seeded PRNG, and bootstrap intervals. */

/** A deterministic PRNG (mulberry32), so shuffles and resamples can be replayed from a seed. */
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

/** Fisher–Yates shuffle that returns a new array and leaves the input alone. */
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
  if (q < 0 || q > 1) throw new RangeError("quantile must be between 0 and 1")
  const sorted = [...values].sort((a, b) => a - b)
  const position = (sorted.length - 1) * q
  const lower = Math.floor(position)
  const upper = Math.ceil(position)
  const low = sorted[lower] as number
  const high = sorted[upper] as number
  return low + (high - low) * (position - lower)
}

export function median(values: readonly number[]): number {
  return quantile(values, 0.5)
}

/** Median absolute deviation: a spread measure that one slow outlier cannot inflate. */
export function medianAbsoluteDeviation(values: readonly number[]): number {
  const center = median(values)
  return median(values.map((value) => Math.abs(value - center)))
}

export interface Interval {
  readonly estimate: number
  readonly low: number
  readonly high: number
  readonly confidence: number
}

/**
 * Percentile-bootstrap confidence interval for the median of a sample.
 *
 * Pass per-block paired differences to get an interval for a difference between two variants:
 * the interval excluding zero is the evidence that the variants differ.
 */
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

/**
 * 95% intervals for quantiles of a series of measurements, by block bootstrap.
 *
 * Neighboring measurements are alike, so whole blocks of the series are resampled, not single
 * values. The values are sorted once, and each resample only counts how often its blocks were drawn.
 */
export function blockIntervals(
  series: ArrayLike<number>,
  quantiles: readonly number[],
  blocks: number,
  options: { readonly resamples?: number; readonly seed?: number } = {},
): (readonly [number, number])[] {
  if (series.length < blocks) throw new RangeError("a block needs at least one measurement")
  const resamples = options.resamples ?? 1_000
  const random = seededRandom(options.seed ?? 1)
  const blockOf = (i: number): number => Math.floor((i * blocks) / series.length)
  const order = Array.from({ length: series.length }, (_, i) => i).sort(
    (a, b) => (series[a] as number) - (series[b] as number),
  )
  const values = Float64Array.from(order, (i) => series[i] as number)
  const owner = Uint16Array.from(order, blockOf)
  const sizes = new Uint32Array(blocks)
  for (const block of owner) sizes[block]! += 1

  const found = quantiles.map(() => new Array<number>(resamples))
  const drawn = new Uint32Array(blocks)
  for (let r = 0; r < resamples; r++) {
    drawn.fill(0)
    let total = 0
    for (let i = 0; i < blocks; i++) {
      const block = Math.floor(random() * blocks)
      drawn[block]! += 1
      total += sizes[block] as number
    }
    quantiles.forEach((q, k) => {
      let left = Math.min(total - 1, Math.floor(q * total))
      let i = 0
      while (left >= (drawn[owner[i] as number] as number)) left -= drawn[owner[i++] as number]!
      ;(found[k] as number[])[r] = values[i] as number
    })
  }
  return found.map((sample) => [quantile(sample, 0.025), quantile(sample, 0.975)] as const)
}
