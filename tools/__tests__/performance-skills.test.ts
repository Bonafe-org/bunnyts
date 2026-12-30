/** The performance skills' scripts: what the scanner flags, and when a challenger wins. */
import { describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  type CompareSpec,
  compare,
  fingerprint,
  verdict,
} from "../../.agents/skills/bunny-perf-language-choice/scripts/compare.ts"
import { surveySource } from "../../.agents/skills/bunny-perf-survey/scripts/survey.ts"
import type { ExperimentRecord } from "../lab/experiment.ts"

const kinds = (source: string, blockingMatters = true): string[] =>
  surveySource("x.ts", source, blockingMatters).map((hit) => `${hit.kind}:${hit.line}`)

describe("survey", () => {
  test("flags awaited file calls only inside a loop", () => {
    const source = [
      "const first = await stat(root)",
      "for (const path of paths) {",
      "  const info = await stat(path)",
      "  // await stat(comment)",
      "}",
      "const last = await readFile(root)",
    ].join("\n")
    expect(kinds(source)).toEqual(["awaited-io-in-loop:3"])
  })

  test("follows nested loops and leaves them at the closing brace", () => {
    const source = [
      "for (const a of list) {",
      "  for (const b of other) {",
      "    if (seen.includes(b)) continue",
      "    const pattern = new RegExp(b)",
      "  }",
      "  if (seen.includes(a)) continue",
      "}",
      "seen.includes(x)",
    ].join("\n")
    expect(kinds(source)).toEqual(["array-rescan-in-loop:3", "regexp-in-loop:4"])
  })

  test("a program per item, an async callback, and a copy through JSON", () => {
    const source = [
      "await Promise.all(items.map(async (item) => {",
      '  Bun.spawn(["git", "show", item])',
      "}))",
      "const copy = JSON.parse(JSON.stringify(value))",
    ].join("\n")
    expect(kinds(source)).toEqual(["process-in-loop:2", "json-round-trip:4"])
  })

  test("a synchronous built-in per item", () => {
    const source = [
      "for (const body of bodies) {",
      "  out.push(gzipSync(body))",
      "}",
      "gzipSync(one)",
    ]
    expect(kinds(source.join("\n"), false)).toEqual(["sync-work-in-loop:2"])
  })

  test("a blocking call counts only where blocking matters", () => {
    const source = 'const text = readFileSync("a")'
    expect(kinds(source, true)).toEqual(["blocking-call:1"])
    expect(kinds(source, false)).toEqual([])
  })
})

const record = (relative: Record<string, [number, number, number]>): ExperimentRecord =>
  ({
    comparisons: Object.entries(relative).map(([variant, [low, estimate, high]]) => ({
      variant,
      baseline: "ts",
      difference: { estimate: 0, low: 0, high: 0, confidence: 0.95 },
      relativeToBaseline: { estimate, low, high, confidence: 0.95 },
      distinguishable: low > 0 || high < 0,
    })),
  }) as unknown as ExperimentRecord

describe("verdict", () => {
  test("keeps the baseline when no interval is wholly past the least gain", () => {
    // Faster on the estimate, but the interval reaches a gain of only 10%.
    expect(verdict(record({ rust: [-0.5, -0.3, -0.1] }), "ts", 0.2).keep).toBe("ts")
    // Slower.
    expect(verdict(record({ blood: [3, 4, 5] }), "ts", 0.2).keep).toBe("ts")
  })

  test("a challenger wins when its whole interval is past the least gain", () => {
    const result = verdict(record({ rust: [-0.6, -0.5, -0.4], blood: [1, 2, 3] }), "ts", 0.2)
    expect(result.keep).toBe("rust")
    expect(result.reason).toBe("40% to 60% faster than ts")
  })

  test("of two that qualify, the larger gain wins", () => {
    const result = verdict(
      record({ rust: [-0.5, -0.4, -0.3], blood: [-0.8, -0.7, -0.6] }),
      "ts",
      0.2,
    )
    expect(result.keep).toBe("blood")
  })
})

describe("answers before timings", () => {
  test("a fingerprint by pattern ignores the shape around the facts", () => {
    const parity = { pattern: "[0-9a-f]{4}", sorted: true }
    expect(fingerprint('{"sha":"beef"},{"sha":"0a1b"}', parity)).toBe(
      fingerprint("0a1b x\nbeef y", parity),
    )
    expect(fingerprint("  same \n", undefined)).toBe("same")
  })

  test("a variant with another answer stops the run before anything is timed", async () => {
    const dir = await mkdtemp(join(tmpdir(), "bunny-perf-"))
    try {
      await Bun.write(
        join(dir, "variants.ts"),
        'export const right = () => "42"\nexport const also = async () => "42"\nexport const wrong = () => "41"\n',
      )
      const spec = (other: string): CompareSpec => ({
        id: "T",
        title: "t",
        hypothesis: "h",
        baseline: "right",
        blocks: 3,
        warmupTrials: 1,
        variants: [
          { id: "right", description: "", module: "./variants.ts", export: "right" },
          { id: "other", description: "", module: "./variants.ts", export: other },
        ],
      })
      await expect(compare(spec("wrong"), dir)).rejects.toThrow("Nothing was timed")
      const result = await compare(spec("also"), dir)
      expect(result.record.variants.map((variant) => variant.samples.length)).toEqual([3, 3])
      // Two functions that return at once: neither is 20% faster over the whole interval.
      expect(result.verdict.keep).toBe("right")
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
