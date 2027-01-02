// The Akasha Lab: its data fits the recording, its browser check finds what the engine found, and every language says everything.
import { describe, expect, test } from "bun:test"
import { labCopy } from "../lib/akasha/copy"
import { createFormatter } from "../lib/akasha/format"
import { applyDiff, getLabData, readRecording } from "../lib/akasha/lab"
import { type CodeText, type LabNode, SCENARIO_IDS } from "../lib/akasha/model"
import { tryInput } from "../lib/akasha/try-input"
import { LOCALES } from "../lib/locales"

const data = await getLabData()
const recording = await readRecording()
const textOf = (code: CodeText) => code.map((l) => l.map(([text]) => text).join("")).join("\n")
const scenario = (id: string) => data.scenarios.find((s) => s.id === id)!

describe("the lab's data", () => {
  test("holds every example, with code that is exactly the recorded text", () => {
    expect(data.scenarios.map((s) => s.id)).toEqual([...SCENARIO_IDS])
    for (const { id, source, record } of recording.scenarios) {
      const shown = scenario(id)
      expect(textOf(shown.source)).toBe(source)
      expect(shown.candidates.map((c) => textOf(c.code))).toEqual(
        record.candidates.map((c) => c.code),
      )
    }
  })

  test("names no person and no folder of the machine it was recorded on", () => {
    expect(JSON.stringify(recording)).not.toMatch(/[A-Z]:\\\\|\/Users\/|\/home\//)
  })

  test("tree nodes and places point into the source", () => {
    for (const { source, tree, opportunities } of data.scenarios) {
      const { length } = textOf(source)
      const check = (node: LabNode): void => {
        expect(node.end <= length && node.start <= node.end).toBe(true)
        for (const child of node.children) {
          expect(child.start >= node.start && child.end <= node.end).toBe(true)
          check(child)
        }
      }
      check(tree)
      for (const { range } of opportunities) expect(range.end).toBeLessThanOrEqual(length)
    }
  })

  test("the page shows a change that can be proposed, and one that was refuted with an input", () => {
    expect(data.scenarios.some((s) => s.proposal !== undefined)).toBe(true)
    expect(scenario("age-by-name").candidates.some((c) => c.counterexample)).toBe(true)
  })

  test("a diff that does not fit its file is an error", () => {
    expect(applyDiff("a\nb\n", "@@ -1,2 +1,2 @@\n a\n-b\n+c\n")).toBe("a\nc\n")
    expect(() => applyDiff("a\nx\n", "@@ -1,2 +1,2 @@\n a\n-b\n+c\n")).toThrow("does not fit")
  })
})

describe("trying an input", () => {
  const original = (id: string) =>
    scenario(id).candidates.find((c) => c.strategy === "original")!.script!

  test("every candidate without a known difference agrees on the sample", () => {
    for (const { id, candidates, sampleInput } of data.scenarios) {
      for (const { label, verdict, script } of candidates) {
        if (script === undefined || verdict !== "no-counterexample") continue
        const trial = tryInput(original(id), script, sampleInput)
        expect({ id, label, trial }).toMatchObject({ trial: { valid: true, same: true } })
      }
    }
  })

  test("the sample shows why the refuted one was refuted", () => {
    const { candidates, sampleInput } = scenario("age-by-name")
    const refuted = candidates.find((c) => c.verdict === "refuted")!
    expect(tryInput(original("age-by-name"), refuted.script!, sampleInput)).toEqual({
      valid: true,
      same: false,
      original: '{"Ana":31,"__proto__":7}',
      candidate: '{"Ana":31}',
    })
  })

  test("text that is not a JSON array is refused, and an error is a result", () => {
    const script = original("days-to-ms")
    for (const input of ["", "{", "7", "{}"]) {
      expect(tryInput(script, script, input)).toEqual({ valid: false })
    }
    const names = original("adult-names")
    expect(tryInput(names, names, "[7]")).toMatchObject({ valid: true, same: true })
  })
})

describe("the lab's words", () => {
  const leaves = (value: unknown, path = ""): [string, string][] =>
    typeof value === "string"
      ? [[path, value]]
      : Object.entries(value as object).flatMap(([key, v]) => leaves(v, `${path}.${key}`))
  const holes = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(String).sort()
  const english = leaves(labCopy("en"))

  test.each(LOCALES.map((l) => l.code))("%s has every string and the same placeholders", (code) => {
    const words = new Map(leaves(labCopy(code)))
    for (const [path, text] of english) {
      const translated = words.get(path)
      expect({ path, holes: holes(translated ?? "") }).toEqual({ path, holes: holes(text) })
      if (path !== ".engineLanguage")
        expect({ path, translated }).not.toMatchObject({ translated: "" })
    }
    expect(words.get(".engineLanguage") === "").toBe(code === "en")
  })

  test("numbers follow the language", () => {
    expect(createFormatter("en").time(4_817)).toBe("4.82 µs")
    expect(createFormatter("pt-BR").time(4_817)).toBe("4,82 µs")
    expect(createFormatter("en").percent(-0.384)).toBe("-38.4%")
    expect(createFormatter("en").bytes(15_712)).toBe("15.3 KiB")
  })
})
