import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { findFunctions } from "../src/analysis/functions.ts"
import { Project } from "../src/analysis/project.ts"
import type { ExecutionResult, Observation } from "../src/runtime/adapter.ts"
import { compareResults, firstDifference } from "../src/validation/compare.ts"
import { generateInputs } from "../src/validation/generate.ts"
import { type Shape, shapesOfParameters } from "../src/validation/shape.ts"
import { shrink } from "../src/validation/shrink.ts"
import { temporaryProject } from "./helpers.ts"

describe("differences", () => {
  test("values a careless comparison would call equal", () => {
    expect(firstDifference(0, -0)).toBe("result")
    expect(firstDifference([1, undefined], [1])).toBe("result.length")
    // oxlint-disable-next-line no-sparse-arrays
    expect(firstDifference([undefined], [,])).toBeDefined()
    expect(firstDifference({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe("result (its keys)")
    expect(firstDifference({ a: undefined }, {})).toBe("result (its keys)")
    expect(firstDifference([], {})).toBe("result")
    expect(firstDifference(new Map([[1, 2]]), new Map([[1, 3]]))).toBe("result.entries[0][1]")
    expect(firstDifference(new Date(1), new Date(2))).toBe("result")
    expect(firstDifference({ a: [{ b: 1 }] }, { a: [{ b: 2 }] })).toBe("result.a[0].b")
  })
  test("values a careless comparison would call different", () => {
    expect(firstDifference([NaN], [NaN])).toBeUndefined()
    expect(firstDifference(new Set([1]), new Set([1]))).toBeUndefined()
    const [a, b]: { self?: unknown }[] = [{}, {}]
    a!.self = a
    b!.self = b
    expect(firstDifference(a, b)).toBeUndefined()
  })

  const result = (observation: Observation, status: ExecutionResult["status"] = "returned") => ({
    status,
    observation,
    durationNs: 1,
    runtime: { id: "bun", version: "" },
    platform: "",
    artifactHash: "",
    metadata: {},
  })
  const compare = (a: ExecutionResult, b: ExecutionResult) =>
    compareResults(a, b, { sameRuntime: true })
  test("effects count as much as results", () => {
    expect(compare(result({ value: 1 }), result({}, "threw"))).toBe("outcome (returned, threw)")
    expect(
      compare(result({ value: 1, argsAfter: [[1]] }), result({ value: 1, argsAfter: [[1, 2]] })),
    ).toBe("arguments after the call[0].length")
    expect(
      compare(
        result({ value: {}, aliases: ["result is argument 1"] }),
        result({ value: {}, aliases: [] }),
      ),
    ).toContain("caller's own objects")
    expect(
      compare(result({ value: {}, classes: ["result: A"] }), result({ value: {}, classes: [] })),
    ).toContain("class")
  })
  test("an engine's message may quote other code, but a different error is different", () => {
    const threw = (name: string, message: string) => result({ error: { name, message } }, "threw")
    expect(
      compare(
        threw("TypeError", "undefined is not an object (evaluating 'a.b')"),
        threw("TypeError", "undefined is not an object (evaluating 'item.b')"),
      ),
    ).toBeUndefined()
    expect(compare(threw("Error", "a"), threw("Error", "b"))).toBe("the error's message")
    expect(compare(threw("Error", "a"), threw("TypeError", "a"))).toBe("the kind of error")
  })
})

describe("inputs", () => {
  const shapes = async (parameters: string, before = "") => {
    await using project = await temporaryProject({
      "a.ts": `${before}\nexport function f(${parameters}) {}`,
    })
    const file = join(project.root, "a.ts")
    const program = new Project([file])
    const fn = findFunctions(program.source(file))[0]!
    return shapesOfParameters(program.checker, fn.node)
  }
  test("types become shapes", async () => {
    const number: Shape = { kind: "number" }
    expect(
      await shapes("a: number, b: readonly string[], c: [number, 'x' | 'y'], d?: number"),
    ).toEqual({
      ok: true,
      shapes: [
        number,
        { kind: "array", element: { kind: "string" } },
        {
          kind: "tuple",
          elements: [
            number,
            {
              kind: "union",
              options: [
                { kind: "literal", value: "x" },
                { kind: "literal", value: "y" },
              ],
            },
          ],
        },
        { kind: "union", options: [number, { kind: "literal", value: undefined }] },
      ],
    })
    expect(
      await shapes("u: U", "interface U { a: number; b?: boolean; c: Record<string, number> }"),
    ).toEqual({
      ok: true,
      shapes: [
        {
          kind: "object",
          fields: [
            { name: "a", shape: number, optional: false },
            { name: "b", shape: { kind: "boolean" }, optional: true },
            { name: "c", shape: { kind: "record", value: number }, optional: false },
          ],
        },
      ],
    })
  })
  test("what cannot be made up is refused with the reason", async () => {
    for (const [parameters, why] of [
      ["g: () => void", "g: () => void is a function"],
      ["x: any", "x: any says nothing"],
      ["m: Map<string, number>", "is a class"],
      ["...xs: number[]", "any number of arguments"],
      ["t: T", "nested too deeply"],
    ] as const) {
      const found = await shapes(parameters, "interface T { next: T }")
      expect(found).toMatchObject({ ok: false, reason: expect.stringContaining(why) })
    }
  })
  const list: Shape = { kind: "array", element: { kind: "number" } }
  const options = { seed: 7, count: 200, size: 12, purpose: "test" } as const
  test("a seed gives the same inputs again, and another seed others", () => {
    const made = generateInputs([list], options)
    expect(generateInputs([list], options)).toEqual(made)
    expect(generateInputs([list], { ...options, seed: 8 })).not.toEqual(made)
  })
  test("test inputs include the awkward values, and measured ones are ordinary and full size", () => {
    const numbers = generateInputs([list], options).flat(2) as number[]
    for (const wanted of [NaN, Infinity, -0, 0]) {
      expect(numbers.some((n) => Object.is(n, wanted))).toBe(true)
    }
    expect(generateInputs([list], options)[0]).toEqual([[]])
    const texts = generateInputs([{ kind: "string" }], options).flat()
    expect(texts).toContain("__proto__")
    const measured = generateInputs([list], { ...options, purpose: "measure" }) as number[][][]
    expect(measured.every(([xs]) => xs!.length === 12 && xs!.every(Number.isFinite))).toBe(true)
  })
})

describe("shrinking", () => {
  test("finds a small input that still fails, within its budget", async () => {
    let asked = 0
    const fails = async ([xs]: readonly unknown[]) => {
      asked++
      return (xs as { n: number }[]).some(({ n }) => n > 10)
    }
    const start = [Array.from({ length: 50 }, (_, n) => ({ n, text: "long text" }))]
    const [small] = (await shrink(start, fails)) as [{ n: number; text: string }[]]
    expect(small).toHaveLength(1)
    expect(small[0]!.n).toBeGreaterThan(10)
    expect(small[0]!.text).toBe("")
    expect(asked).toBeLessThanOrEqual(300)
  })
})
