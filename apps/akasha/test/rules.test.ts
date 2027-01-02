/** What each rule rewrites, and the cases next to it that it must leave alone. */
import { describe, expect, test } from "bun:test"
import { constantFold } from "../src/rules/constant-fold.ts"
import { filterFirst } from "../src/rules/filter-first.ts"
import { filterLength } from "../src/rules/filter-length.ts"
import { fuseMapFilter } from "../src/rules/fuse-map-filter.ts"
import { includesInLoop } from "../src/rules/includes-in-loop.ts"
import { BUILT_IN_RULES, RuleRegistry } from "../src/rules/registry.ts"
import type { Rule } from "../src/rules/rule.ts"
import { splitJoin } from "../src/rules/split-join.ts"
import { spreadInReduce } from "../src/rules/spread-in-reduce.ts"
import { rewrites } from "./helpers.ts"

const only = async (rule: Rule, text: string, form: string): Promise<string> => {
  const found = (await rewrites(rule, text)).find((r) => r.form === form)
  expect(found?.errors).toEqual([])
  return found!.text
}
const ignores = async (rule: Rule, ...bodies: readonly string[]): Promise<void> => {
  for (const body of bodies) {
    expect({ body, found: await rewrites(rule, body) }).toEqual({ body, found: [] })
  }
}

describe("array/fuse-map-filter", () => {
  test("writes one loop, in the file's own style", async () => {
    const text = `// before
export function f(xs: number[]): number[] {
\tconst kept = xs.map((x) => x * 2).filter((y) => y > 4); // why
\treturn kept;
}
`
    expect(await only(fuseMapFilter, text, "for-of")).toBe(
      `// before
export function f(xs: number[]): number[] {
\tconst kept: number[] = [];
\tfor (const item of xs) {
\t\tconst mapped = item * 2;
\t\tif (mapped > 4) kept.push(mapped);
\t}
\treturn kept; // why
}
`.replace("}\n\treturn kept; // why", "} // why\n\treturn kept;"),
    )
  })

  test("keeps an index that still means the same, and only that one", async () => {
    const indexed =
      "function f(xs: number[]) { return xs.map((x, i) => x + i).filter((y) => y > 1) }"
    const found = await rewrites(fuseMapFilter, indexed)
    expect(found.map((r) => r.form)).toEqual(["indexed"])
    expect(found[0]!.text).toContain("item + index")
    await ignores(
      fuseMapFilter,
      "function f(xs: number[]) { return xs.filter((x) => x > 1).map((x, i) => x + i) }",
    )
  })

  test("writes a shorthand property out when its variable is renamed", async () => {
    const text = "function f(xs: number[]) { return xs.filter((x) => x > 1).map((x) => ({ x })) }"
    expect(await only(fuseMapFilter, text, "for-of")).toContain("({ x: item })")
  })

  test("leaves alone what could be noticed", async () => {
    await ignores(
      fuseMapFilter,
      // Side effects, in an order that would change.
      "function f(xs: number[], log: number[]) { return xs.map((x) => log.push(x)).filter((y) => y > 1) }",
      "let n = 0; function f(xs: number[]) { return xs.map((x) => x + n++).filter((y) => y > 1) }",
      "function f(xs: number[]) { return xs.map((x) => Math.random() * x).filter((y) => y > 1) }",
      "declare function g(x: number): number; function f(xs: number[]) { return xs.map((x) => g(x)).filter((y) => y > 1) }",
      // A getter is code too.
      "class A { get v() { return 1 } } function f(xs: A[]) { return xs.map((x) => x.v).filter((y) => y > 1) }",
      // Not an array, one step only, a callback from elsewhere.
      "declare class L { map(f: (x: number) => number): L; filter(f: (x: number) => boolean): L } function f(xs: L) { return xs.map((x) => x).filter((y) => y > 1) }",
      "function f(xs: number[]) { return xs.map((x) => x * 2) }",
      "function f(xs: number[], keep: (x: number) => boolean) { return xs.map((x) => x).filter(keep) }",
      "function f(xs: number[] | undefined) { return xs?.map((x) => x).filter((y) => y > 1) }",
    )
  })

  test("does not find itself in its own result", async () => {
    const text = "function f(xs: number[]) { return xs.map((x) => x * 2).filter((y) => y > 4) }"
    for (const { text: once } of await rewrites(fuseMapFilter, text)) {
      expect(await rewrites(fuseMapFilter, once)).toEqual([])
    }
  })
})

describe("array/filter-length", () => {
  test("counts in any expression, and with a loop where a statement fits", async () => {
    const nested = "function f(xs: number[]) { return xs.filter((x) => x > 1).length / 2 }"
    const found = await rewrites(filterLength, nested)
    expect(found.map((r) => r.form)).toEqual(["reduce"])
    expect(found[0]!.text).toContain(
      "xs.reduce((count, item) => (item > 1 ? count + 1 : count), 0) / 2",
    )
    const alone = "function f(xs: number[]) { return xs.filter((x) => x > 1).length }"
    expect((await rewrites(filterLength, alone)).map((r) => r.form)).toEqual(["reduce", "for-of"])
  })
  test("uses names the function does not have", async () => {
    const text =
      "function f(xs: number[], count: number) { return xs.filter((x) => x > count).length }"
    expect(await only(filterLength, text, "for-of")).toContain("if (item > count) count2++")
  })
})

test("array/filter-first finds [0] and at(0), and not another index", async () => {
  const text = "function f(xs: number[]) { return xs.filter((x) => x > 1)[0] }"
  expect(await only(filterFirst, text, "find")).toContain("return xs.find((x) => x > 1)")
  expect(await rewrites(filterFirst, text.replace("[0]", ".at(0)"))).toHaveLength(1)
  await ignores(filterFirst, text.replace("[0]", "[1]"), text.replace("x > 1", "Math.random() > x"))
})

describe("object/spread-in-reduce", () => {
  test("rewrites objects and arrays", async () => {
    const object =
      "function f(xs: string[]): Record<string, number> { return xs.reduce((all, x) => ({ ...all, [x]: x.length }), {} as Record<string, number>) }"
    expect(await only(spreadInReduce, object, "from-entries")).toContain(
      "Object.fromEntries(xs.map((x) => [x, x.length]))",
    )
    const array =
      "function f(xs: number[]): number[] { return xs.reduce((all, x) => [...all, x * 2], [] as number[]) }"
    expect(await only(spreadInReduce, array, "map")).toContain("return xs.map((x) => x * 2)")
  })
  test("leaves a reduce alone that reads what it built, or starts from something", async () => {
    await ignores(
      spreadInReduce,
      "function f(xs: string[]) { return xs.reduce((all, x) => ({ ...all, [x]: Object.keys(all).length }), {} as Record<string, number>) }",
      "function f(xs: string[], all: string[]) { return xs.reduce((all, x) => [...all, x + all[0]], [] as string[]) }",
      "function f(xs: string[]) { return xs.reduce((all, x) => ({ ...all, [x]: 1 }), { a: 1 } as Record<string, number>) }",
    )
  })
})

describe("collection/includes-in-loop", () => {
  test("builds the set once, where the array is ready", async () => {
    const text = `function f(a: string[], b: string[]) {
  const known = b.slice(1)
  return a.filter((x) => known.includes(x))
}`
    expect(await only(includesInLoop, text, "set")).toBe(`function f(a: string[], b: string[]) {
  const known = b.slice(1)
  const knownSet = new Set(known)
  return a.filter((x) => knownSet.has(x))
}`)
  })
  test("gives an arrow function without a block one", async () => {
    const text = "const f = (a: string[], b: string[]) => a.filter((x) => b.includes(x))"
    expect(await only(includesInLoop, text, "set")).toContain("const bSet = new Set(b)")
  })
  test("leaves an array alone that may change, and a search outside of a loop", async () => {
    await ignores(
      includesInLoop,
      "function f(a: string[], b: string[]) { for (const x of a) if (!b.includes(x)) b.push(x); return b }",
      "function f(a: string[], b: string[], c: string[]) { for (const x of a) if (!b.includes(x)) c.push(x); return c }",
      "function f(a: string[], b: string[]) { const c = b; return a.filter((x) => b.includes(x) && c.length) }",
      "function f(a: string[], b: string[]) { return b.includes(a[0]!) }",
      "function f(a: string, b: string) { return [...a].filter((x) => b.includes(x)) }",
    )
  })
})

test("string/split-join leaves $ and empty texts alone", async () => {
  const text = 'function f(s: string) { return s.split(", ").join(";") }'
  expect(await only(splitJoin, text, "replace-all")).toContain('s.replaceAll(", ", ";")')
  await ignores(
    splitJoin,
    'function f(s: string) { return s.split("a").join("$&") }',
    'function f(s: string) { return s.split("").join("-") }',
    'function f(s: string) { return s.split(/a/).join("-") }',
  )
})

test("constant/fold computes whole expressions and skips what it cannot write exactly", async () => {
  const text = "function f(d: number) { return d * (24 * 60) + 0.1 + 0.2 }"
  const folded = await only(constantFold, text, "literal")
  // `d * 1440 + 0.1 + 0.2` adds from the left, so the two literals are never added together.
  expect(folded).toContain("d * 1440 + 0.1 + 0.2")
  await ignores(
    constantFold,
    "function f() { return 1 / 0 }",
    "function f() { return 1 - 2 }",
    "function f(d: number) { return d * 2 }",
  )
})

test("rules work on JavaScript as far as its types are known", async () => {
  const text = `/** @param {number[]} xs */
function f(xs) { return xs.map((x) => x * 2).filter((y) => y > 4) }`
  const found = await rewrites(fuseMapFilter, text, "js")
  expect(found).toHaveLength(2)
  for (const { text: rewritten } of found) expect(rewritten).not.toMatch(/: number\[\]|\]!/)
})

describe("registry", () => {
  test("registering a rule twice keeps one, and another under its id is refused", () => {
    const registry = new RuleRegistry()
    registry.register(constantFold)
    expect(registry.list()).toHaveLength(BUILT_IN_RULES.length)
    expect(() => registry.register({ ...constantFold })).toThrow("already registered")
  })
  test("the order of registration does not matter", () => {
    const reversed = new RuleRegistry([...BUILT_IN_RULES].reverse())
    expect(reversed.describe()).toEqual(new RuleRegistry().describe())
  })
})
