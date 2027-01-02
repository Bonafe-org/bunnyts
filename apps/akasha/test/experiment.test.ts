/** Whole experiments, from a file to advice, and what the store keeps of them. */
import { Database } from "bun:sqlite"
import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { Akasha, AkashaError, type ExperimentRecord } from "../src/index.ts"
import { temporaryProject } from "./helpers.ts"

const QUICK = { cases: 60, blocks: 5, inputSize: 50 } as const
const ADULTS = `export interface User { name: string; age: number }
export function adultNames(users: User[]): string[] {
  return users.filter((user) => user.age >= 18).map((user) => user.name)
}
`
const verdicts = (record: ExperimentRecord): Record<string, string> =>
  Object.fromEntries(
    record.validations.map((v) => [
      record.candidates.find((c) => c.id === v.candidateId)!.label,
      v.verdict,
    ]),
  )

test("an experiment goes from code to measured candidates, and changes no source", async () => {
  await using project = await temporaryProject({ "a.ts": ADULTS })
  using akasha = new Akasha(project.root)
  const seen: string[] = []
  const record = await akasha.experiment({
    file: "a.ts",
    ...QUICK,
    onProgress: ({ status }) => seen.push(status),
  })
  expect([...new Set(seen)]).toEqual(["generating", "validating", "measuring", "completed"])
  expect(record).toMatchObject({
    schemaVersion: 1,
    status: "completed",
    strategyUsed: "exhaustive",
    searchSpace: 3,
    stoppedBecause: "exhausted",
  })
  const [original, ...rest] = record.candidates
  expect(original!.strategy).toBe("original")
  expect(rest).toHaveLength(2)
  for (const candidate of rest) {
    expect(candidate).toMatchObject({
      strategy: "rule",
      originalId: original!.id,
      parents: [original!.id],
      sourceLanguage: "typescript",
      implementationLanguage: "typescript",
      backend: "bun",
    })
  }
  expect(Object.values(verdicts(record))).toEqual(["no-counterexample", "no-counterexample"])
  const [run] = record.runs
  expect(run!.order).toHaveLength(5)
  for (const block of run!.order) expect(block).toHaveLength(4)
  expect(run!.measurements.map((m) => m.samples.length)).toEqual([5, 5, 5])
  expect(await project.read("a.ts")).toBe(ADULTS)

  // The same experiment again is the same experiment, with one more run.
  const again = await akasha.experiment({ file: "a.ts", ...QUICK })
  expect(again.id).toBe(record.id)
  expect(again.candidates).toEqual(record.candidates)
  expect(again.runs).toHaveLength(2)
  const repeated = await akasha.benchmark(record.id, { blocks: 6 })
  expect(repeated.runs.map((r) => r.blocks).sort()).toEqual([5, 5, 6])
  expect(akasha.counts()).toMatchObject({ experiments: 1, implementations: 3, runs: 3 })
  expect(akasha.report(record.id)).toEqual(repeated)
}, 60_000)

test("two rewrites of one function can be used together", async () => {
  await using project = await temporaryProject({
    "a.ts": `export function f(xs: number[]): string {
  const low = xs.filter((x) => x < 0).length
  const high = xs.filter((x) => x > 9).length
  return low + "/" + high
}
`,
  })
  using akasha = new Akasha(project.root)
  const record = await akasha.experiment({ file: "a.ts", ...QUICK, benchmark: false })
  expect(record.candidates).toHaveLength(9)
  expect(record.validations.filter((v) => v.verdict === "refuted")).toEqual([])
})

test("without measuring, two runs give the same record to the byte", async () => {
  const run = async (): Promise<string> => {
    await using project = await temporaryProject({ "a.ts": ADULTS })
    using akasha = new Akasha(project.root)
    return JSON.stringify(await akasha.experiment({ file: "a.ts", ...QUICK, benchmark: false }))
  }
  const [first, second] = await Promise.all([run(), run()])
  expect(second).toBe(first)
  expect(JSON.parse(first)).toMatchObject({ runs: [], recommendation: { kind: "no-decision" } })
}, 30_000)

describe("candidates written by hand", () => {
  const experiment = async (
    source: string,
    candidates: Readonly<Record<string, string>>,
  ): Promise<ExperimentRecord> => {
    await using project = await temporaryProject({ "a.ts": source, ...candidates })
    using akasha = new Akasha(project.root)
    const hypotheses = Object.keys(candidates)
    return await akasha.experiment({
      file: "a.ts",
      ...QUICK,
      cases: 200,
      benchmark: false,
      hypotheses,
    })
  }

  test("plausible rewrites that are wrong are refuted, with a small example", async () => {
    const head = "export function byId(keys: string[]): Record<string, string[]>"
    const record = await experiment(
      `${head} {\n  return Object.fromEntries(keys.map((key) => [key, [key]]))\n}\n`,
      {
        // Sets the prototype for the key "__proto__", and loses the entry.
        "assign.ts": `${head} {\n  const all: Record<string, string[]> = {}\n  for (const key of keys) all[key] = [key]\n  return all\n}`,
        "same.ts": `${head} {\n  const all: [string, string[]][] = []\n  for (const key of keys) all.push([key, [key]])\n  return Object.fromEntries(all)\n}`,
      },
    )
    expect(verdicts(record)).toEqual({ "assign.ts": "refuted", "same.ts": "no-counterexample" })
    const refuted = record.validations.find((v) => v.verdict === "refuted")!
    expect(refuted.counterexample!.input).toBe('[ "__proto__" ]')
  }, 30_000)

  test("so are changed arguments, lost ties and -0", async () => {
    const record = await experiment(
      "export const f = (xs: number[]): number[] => xs.toSorted((a, b) => a - b).map((x) => x + 0)\n",
      {
        "sorts-in-place.ts":
          "export const f = (xs: number[]): number[] => xs.sort((a, b) => a - b).map((x) => x + 0)",
        "keeps-minus-zero.ts":
          "export const f = (xs: number[]): number[] => xs.toSorted((a, b) => a - b)",
      },
    )
    expect(Object.values(verdicts(record))).toEqual(["refuted", "refuted"])
  }, 30_000)

  test("one that changes the function's type is refused without running it", async () => {
    const record = await experiment("export const f = (x: number): number => x\n", {
      "wider.ts": "export const f = (x: number): number | string => x",
    })
    expect(record.validations[0]).toMatchObject({ verdict: "refuted", cases: 0 })
    expect(record.validations[0]!.typeErrors[0]).toContain("type changes")
  }, 30_000)

  test("a text without the function is an error", async () => {
    await expect(
      experiment("export const f = (x: number): number => x\n", { "b.ts": "const g = 1" }),
    ).rejects.toThrow("does not declare a function f")
  })
})

describe("what cannot be tested says so", () => {
  const attempt = async (source: string, functionName?: string): Promise<unknown> => {
    await using project = await temporaryProject({ "a.ts": source })
    using akasha = new Akasha(project.root)
    return await akasha.experiment({
      file: "a.ts",
      ...QUICK,
      ...(functionName !== undefined && { functionName }),
    })
  }
  test.each([
    ["export const f = (x: number): number => x * Math.random()", "different results"],
    ["export const f = (g: () => number): number => g()", "experiment file"],
    ["export const f = (x: number): number =>", "TS"],
    ["export const f = (x: number) => x\nexport const g = f", "no function h"],
  ])(
    "%s",
    async (source, message) => {
      const failure = attempt(source, message.includes(" h") ? "h" : undefined)
      await expect(failure).rejects.toThrow(AkashaError)
      await expect(failure).rejects.toThrow(message)
    },
    30_000,
  )
})

test("an experiment file brings inputs and other languages, and a cancel stops it", async () => {
  await using project = await temporaryProject({
    "a.ts": "export const f = (m: Map<string, number>): number => m.size\n",
    "a.akasha.ts": `export default {
  target: "./a.ts#f",
  constraints: ["Up to three entries."],
  inputs: (random: () => number) => [new Map(Array.from({ length: Math.floor(random() * 4) }, (_, i) => [String(i), i]))],
}`,
    "count.ts": "export const f = (m: Map<string, number>): number => [...m].length",
  })
  using akasha = new Akasha(project.root)
  const options = {
    file: "a.ts",
    ...QUICK,
    benchmark: false,
    experimentFile: "a.akasha.ts",
    hypotheses: ["count.ts"],
  }
  const record = await akasha.experiment(options)
  expect(verdicts(record)).toEqual({ "count.ts": "no-counterexample" })
  expect(record.validations[0]!.constraints).toContain("Up to three entries.")
  const cancel = new AbortController()
  cancel.abort()
  await expect(akasha.experiment({ ...options, signal: cancel.signal })).rejects.toThrow()
}, 30_000)

test("a file outside the project is not read, not even as a hypothesis", async () => {
  await using outside = await temporaryProject({ "b.ts": "export const f = () => 1" })
  await using project = await temporaryProject({ "a.ts": "export const f = (x: number) => x" })
  using akasha = new Akasha(project.root)
  const hypotheses = [join(outside.root, "b.ts")]
  await expect(akasha.experiment({ file: "a.ts", hypotheses })).rejects.toThrow("outside")
})

describe("the store", () => {
  test("offers earlier results as evidence, with where they differ from here", async () => {
    await using project = await temporaryProject({ "a.ts": ADULTS })
    using akasha = new Akasha(project.root)
    const record = await akasha.experiment({ file: "a.ts", ...QUICK, blocks: 12 })
    // Formatting and comments do not hide what is known about the code.
    await project.write("b.ts", ADULTS.replace("  return", "  // names\n\n    return"))
    const { evidence } = await akasha.inspect("b.ts")
    const found = evidence["b.ts#adultNames"]!
    // A run that was too noisy to count is no evidence.
    expect(found).toHaveLength(record.runs[0]!.noisy ? 0 : 2)
    for (const each of found) {
      expect(each.applies).toEqual(["platform", "processor", "Bun version"])
      expect(each.differs).toEqual(["input size (50)"])
    }
  }, 30_000)

  test("refuses a file from a newer version, and leaves it alone", async () => {
    await using project = await temporaryProject({ "a.ts": "" })
    new Akasha(project.root)[Symbol.dispose]()
    const path = join(project.root, ".akasha", "akasha.sqlite")
    {
      using db = new Database(path)
      db.run("PRAGMA user_version = 99")
    }
    expect(() => new Akasha(project.root)).toThrow("newer version")
    using db = new Database(path)
    expect(db.query("PRAGMA user_version").get()).toEqual({ user_version: 99 })
  })
})
