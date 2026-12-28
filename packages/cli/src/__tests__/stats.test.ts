import { describe, expect, test } from "bun:test"
import {
  blockIntervals,
  bootstrapMedian,
  median,
  medianAbsoluteDeviation,
  quantile,
  seededRandom,
  shuffled,
} from "../stats.ts"

describe("blockIntervals", () => {
  test("covers the true quantile about 95% of the time", () => {
    const random = seededRandom(5)
    let covered = 0
    for (let run = 0; run < 200; run++) {
      const series = Array.from({ length: 2_000 }, () => random())
      const [low, high] = blockIntervals(series, [0.9], 40, { seed: run, resamples: 300 })[0]!
      if (low <= 0.9 && 0.9 <= high) covered++
    }
    expect(covered).toBeGreaterThan(200 * 0.88)
    expect(covered).toBeLessThan(200)
  })

  test("is wider when whole stretches of the series are slow", () => {
    const width = (series: number[]) => {
      const [low, high] = blockIntervals(series, [0.5], 40)[0]!
      return high - low
    }
    const random = seededRandom(9)
    const noise = Array.from({ length: 4_000 }, () => random())
    const stretches = noise.map((value, i) => value + (Math.floor(i / 400) % 2))
    const mixed = noise.map((value, i) => value + (i % 2))
    expect(width(stretches)).toBeGreaterThan(width(mixed) * 2)
  })
})

describe("bootstrap and summaries", () => {
  test("quantile interpolates between order statistics and rejects bad input", () => {
    expect(quantile([4, 1, 3, 2], 0)).toBe(1)
    expect(quantile([4, 1, 3, 2], 1)).toBe(4)
    expect(median([4, 1, 3, 2])).toBe(2.5)
    expect(median([5, 1, 3])).toBe(3)
    expect(quantile([0, 10], 0.25)).toBe(2.5)
    expect(() => quantile([], 0.5)).toThrow(RangeError)
    expect(() => quantile([1], 1.5)).toThrow(RangeError)
  })

  test("the median absolute deviation ignores a single outlier", () => {
    expect(medianAbsoluteDeviation([1, 2, 3, 4, 5])).toBe(1)
    expect(medianAbsoluteDeviation([1, 2, 3, 4, 5000])).toBe(1)
  })

  test("the same seed replays the same shuffle, and a shuffle keeps every item", () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8]
    const first = shuffled(items, seededRandom(42))
    expect(shuffled(items, seededRandom(42))).toEqual(first)
    expect(shuffled(items, seededRandom(43))).not.toEqual(first)
    expect([...first].sort((a, b) => a - b)).toEqual(items)
    expect(items).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  })

  test("the bootstrap interval contains a real shift and is reproducible", () => {
    const random = seededRandom(7)
    const shifted = Array.from({ length: 40 }, () => 10 + (random() - 0.5) * 2)
    const interval = bootstrapMedian(shifted, { seed: 1 })
    expect(interval.low).toBeLessThanOrEqual(interval.estimate)
    expect(interval.high).toBeGreaterThanOrEqual(interval.estimate)
    expect(interval.low).toBeGreaterThan(9)
    expect(interval.high).toBeLessThan(11)
    expect(bootstrapMedian(shifted, { seed: 1 })).toEqual(interval)
  })

  test("the bootstrap interval straddles zero when there is no effect", () => {
    const random = seededRandom(11)
    const noise = Array.from({ length: 40 }, () => random() - 0.5)
    const interval = bootstrapMedian(noise, { seed: 2 })
    expect(interval.low).toBeLessThan(0)
    expect(interval.high).toBeGreaterThan(0)
    expect(() => bootstrapMedian([1], { seed: 1 })).toThrow(RangeError)
  })
})
