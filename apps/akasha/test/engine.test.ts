/** The parts that decide: statistics, ranking, search, advice, edits and diffs. */
import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import * as bunny from "../../../packages/cli/src/stats.ts"
import * as statistics from "../src/bench/statistics.ts"
import type { BenchmarkRun, Candidate } from "../src/contracts/index.ts"
import { contentId } from "../src/hash.ts"
import { paretoFront } from "../src/lab/pareto.ts"
import { recommend } from "../src/lab/recommend.ts"
import {
  type Genome,
  genomeKey,
  type Score,
  search,
  type SearchOptions,
} from "../src/lab/search.ts"
import { unifiedDiff } from "../src/refactor/diff.ts"
import { applyEdits } from "../src/variants/edits.ts"
import { temporaryProject } from "./helpers.ts"

test("the statistics give the same numbers as BunnyTS's own", () => {
  const draw = statistics.seededRandom(42)
  const same = bunny.seededRandom(42)
  const values = Array.from({ length: 101 }, () => draw())
  expect(values).toEqual(Array.from({ length: 101 }, () => same()))
  for (const q of [0, 0.1, 0.5, 0.975, 1]) {
    expect(statistics.quantile(values, q)).toBe(bunny.quantile(values, q))
  }
  expect(statistics.medianAbsoluteDeviation(values)).toBe(bunny.medianAbsoluteDeviation(values))
  const options = { seed: 3, resamples: 500 }
  expect(statistics.bootstrapMedian(values, options)).toEqual(
    bunny.bootstrapMedian(values, options),
  )
  const order = statistics.shuffled(values, statistics.seededRandom(5))
  expect(order).toEqual(bunny.shuffled(values, bunny.seededRandom(5)))
})

test("the front keeps every point that nothing beats on both measures", () => {
  const points = [
    { id: "fast", ns: 1, bytes: 9 },
    { id: "small", ns: 9, bytes: 1 },
    { id: "middle", ns: 5, bytes: 5 },
    { id: "beaten", ns: 6, bytes: 5 },
    { id: "unseen", ns: 2, bytes: Number.POSITIVE_INFINITY },
  ]
  expect(paretoFront(points).map((p) => p.id)).toEqual(["fast", "middle", "small"])
})

describe("search", () => {
  const forms = [2, 1, 3, 2, 1]
  /** Each rewrite saves something, and one of them is always wrong. */
  const saved = [
    [0, 1, 5],
    [0, 4],
    [0, 3, 2, 1],
    [0, 2, 6],
    [0, 1],
  ]
  const evaluate: SearchOptions["evaluate"] = async (genomes) => {
    const scores = new Map<string, Score>()
    for (const genome of genomes) {
      if (genome[1] === 1) continue
      const gain = genome.reduce((sum, form, place) => sum + saved[place]![form]!, 0)
      scores.set(genomeKey(genome), { ns: 100 - gain, bytes: 1 })
    }
    return scores
  }
  const options = { forms, seed: 1, maxCandidates: 1000, outOfTime: () => false, evaluate }
  const tried = (found: Awaited<ReturnType<typeof search>>): string[] =>
    found.generations.flatMap((g) => g.genomes.map(genomeKey))

  test("exhaustive tries every combination once", async () => {
    const found = await search({ ...options, strategy: "exhaustive" })
    expect(found.stoppedBecause).toBe("exhausted")
    expect(new Set(tried(found)).size).toBe(3 * 2 * 4 * 3 * 2 - 1)
    expect(found.generations.at(-1)!.front).toEqual(["2.0.1.2.1"])
  })
  test("evolution finds the best without trying everything, and builds on nothing refuted", async () => {
    const found = await search({ ...options, strategy: "evolve", maxCandidates: 80 })
    expect(found.generations.at(-1)!.front).toEqual(["2.0.1.2.1"])
    expect(tried(found).length).toBeLessThanOrEqual(80)
    const later = found.generations.slice(1).flatMap((g) => g.genomes)
    expect(later.some((genome) => genome[1] === 1)).toBe(false)
  })
  test("random and evolving searches repeat exactly from a seed", async () => {
    for (const strategy of ["random", "evolve"] as const) {
      const once = await search({ ...options, strategy, maxCandidates: 30 })
      expect(await search({ ...options, strategy, maxCandidates: 30 })).toEqual(once)
      const other = await search({ ...options, strategy, maxCandidates: 30, seed: 2 })
      expect(tried(other)).not.toEqual(tried(once))
      expect(new Set(tried(once)).size).toBe(tried(once).length)
    }
  })
  test("the budgets end it, and say so", async () => {
    const few = await search({ ...options, strategy: "random", maxCandidates: 5 })
    expect([few.stoppedBecause, tried(few).length]).toEqual(["candidate-budget", 5])
    const late = await search({ ...options, strategy: "exhaustive", outOfTime: () => true })
    expect([late.stoppedBecause, tried(late).length]).toEqual(["time-budget", 0])
    const nothing = await search({ ...options, forms: [], strategy: "evolve" })
    expect(nothing).toEqual({ generations: [], stoppedBecause: "exhausted" })
  })
  test("a large space is sampled without listing it", async () => {
    const wide = Array.from({ length: 40 }, () => 3)
    const score = async (genomes: readonly Genome[]) =>
      new Map(genomes.map((g) => [genomeKey(g), { ns: 1, bytes: 1 }]))
    const found = await search({
      ...options,
      forms: wide,
      strategy: "random",
      maxCandidates: 20,
      evaluate: score,
    })
    expect(tried(found)).toHaveLength(20)
  })
})

describe("advice", () => {
  const candidate = (id: string, steps = 1, backend = "bun"): Candidate =>
    ({ id, label: id, backend, history: Array.from({ length: steps }) }) as unknown as Candidate
  const interval = (low: number, estimate: number, high: number) => ({
    low,
    estimate,
    high,
    confidence: 0.95,
  })
  const run = (
    relatives: Record<string, [number, number, number]>,
    control: [number, number, number] = [-0.01, 0, 0.01],
    noisy = false,
  ): BenchmarkRun =>
    ({
      noisy,
      inputSize: 10,
      control: interval(...control),
      measurements: [
        { candidateId: "original", callNs: 100, allocatedBytes: 1000 },
        ...Object.entries(relatives).map(([candidateId, r]) => ({
          candidateId,
          callNs: 100 * (1 + r[1]),
          allocatedBytes: 500,
          relative: interval(...r),
        })),
      ],
    }) as unknown as BenchmarkRun

  test("a clear gain is adopted, with its interval", () => {
    const advice = recommend(run({ a: [-0.32, -0.3, -0.28] }), [candidate("a")])
    expect(advice).toMatchObject({ kind: "adopt", candidateId: "a" })
    expect(advice.reason).toContain("30% less time (95% interval 28% to 32%) and less memory")
  })
  test("no gain, a small gain and a gain inside the noise are not", () => {
    for (const r of [
      [-0.01, 0, 0.01],
      [-0.04, -0.035, -0.03],
      [-0.3, -0.15, 0.02],
    ] as const) {
      expect(recommend(run({ a: [...r] }), [candidate("a")]).kind).toBe("keep-original")
    }
    const unsteady = run({ a: [-0.12, -0.1, -0.08] }, [-0.09, 0, 0.09])
    expect(recommend(unsteady, [candidate("a")]).kind).toBe("keep-original")
  })
  test("a noisy run decides nothing, whatever it measured", () => {
    const noisy = run({ a: [-0.9, -0.9, -0.9] }, [0, 0.2, 0.4], true)
    expect(recommend(noisy, [candidate("a")]).kind).toBe("no-decision")
    expect(recommend(undefined, []).kind).toBe("no-decision")
  })
  test("of two that are equally fast, the smaller change wins", () => {
    const found = run({ two: [-0.32, -0.31, -0.3], one: [-0.31, -0.3, -0.29] })
    const advice = recommend(found, [candidate("two", 2), candidate("one", 1)])
    expect(advice.candidateId).toBe("one")
  })
  test("another language is mentioned and never adopted", () => {
    const found = run({ rust: [-0.9, -0.8, -0.7] })
    const advice = recommend(found, [candidate("rust", 0, "ffi")])
    expect(advice.kind).toBe("keep-original")
    expect(advice.reason).toContain("rust is faster, by 80%, and would be a change of architecture")
  })
})

describe("edits", () => {
  test("are applied together, and refused when they overlap", () => {
    const text = "one two three"
    expect(
      applyEdits(text, [
        { start: 8, end: 13, text: "3" },
        { start: 0, end: 3, text: "1" },
      ]),
    ).toBe("1 two 3")
    expect(
      applyEdits(text, [
        { start: 0, end: 5, text: "" },
        { start: 4, end: 7, text: "" },
      ]),
    ).toBeUndefined()
    expect(
      applyEdits(text, [
        { start: 4, end: 4, text: "a" },
        { start: 4, end: 4, text: "b" },
      ]),
    ).toBeUndefined()
    expect(applyEdits(text, [{ start: 4, end: 99, text: "" }])).toBeUndefined()
  })
  test("use the line endings of the file", () => {
    expect(applyEdits("a\r\nb\r\n", [{ start: 0, end: 1, text: "x\ny" }])).toBe("x\r\ny\r\nb\r\n")
  })
})

test("git accepts the diff, with and without a line break at the end", async () => {
  const lines = Array.from({ length: 30 }, (_, i) => `line ${i}`)
  const changed = lines.with(3, "changed").toSpliced(20, 2).toSpliced(25, 0, "new")
  const last = lines.with(29, "the last one")
  for (const [before, after] of [
    [`${lines.join("\n")}\n`, `${changed.join("\n")}\n`],
    [lines.join("\n"), last.join("\n")],
    [`${lines.join("\n")}\n`, last.join("\n")],
  ] as const) {
    await using project = await temporaryProject({
      "a.txt": before,
      "a.patch": unifiedDiff("a.txt", before, after),
    })
    const git = Bun.spawn(["git", "-c", "core.autocrlf=false", "apply", "a.patch"], {
      cwd: project.root,
      stderr: "pipe",
    })
    expect(await new Response(git.stderr).text()).toBe("")
    expect(await project.read("a.txt")).toBe(after)
  }
  expect(unifiedDiff("a", "x", "x")).toBe("")
})

test("an id depends on every part, and on where one part ends", () => {
  expect(contentId("x", "ab", "c")).toBe(contentId("x", "ab", "c"))
  expect(contentId("x", "ab", "c")).not.toBe(contentId("x", "a", "bc"))
})

// Akasha must stay a product of its own: it may be taken out of this repository as it is.
test("nothing depends on BunnyTS or Warren", async () => {
  const root = join(import.meta.dir, "..")
  const offenders: string[] = []
  for await (const file of new Bun.Glob("{src,bin,examples,scripts}/**/*.ts").scan(root)) {
    const text = await Bun.file(join(root, file)).text()
    if (/from "(@bunnyts\/|bunny-warren)/.test(text)) offenders.push(file)
  }
  const { dependencies } = (await Bun.file(join(root, "package.json")).json()) as {
    dependencies: Record<string, string>
  }
  expect(offenders).toEqual([])
  expect(Object.keys(dependencies).sort()).toEqual(["typescript", "zod"])
})
