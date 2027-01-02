import { describe, expect, test } from "bun:test"
import { mkdir, symlink } from "node:fs/promises"
import { join } from "node:path"
import { analyze } from "../src/analysis/analyze.ts"
import { Project } from "../src/analysis/project.ts"
import type { AstNode } from "../src/contracts/index.ts"
import { Akasha } from "../src/index.ts"
import { RuleRegistry } from "../src/rules/registry.ts"
import { temporaryProject } from "./helpers.ts"

const FIXTURES = join(import.meta.dir, "fixtures")
const rules = new RuleRegistry()

test("functions, calls between files and opportunities are found with their place", async () => {
  await using project = await temporaryProject({
    "a.ts":
      'import { twice as double } from "./b"\nexport const f = (n: number) => double(n) + Math.abs(n)\n',
    "b.ts":
      "function twice(n: number) { return n * 2 }\nexport { twice }\nexport class C { go() { return twice(1) } }\n",
  })
  const { files } = await analyze(project.root, ".", rules)
  const functions = files.flatMap((file) => file.functions)
  expect(functions.map(({ id, exported, calls }) => ({ id, exported, calls }))).toEqual([
    { id: "a.ts#f", exported: true, calls: ["b.ts#twice"] },
    { id: "b.ts#twice", exported: true, calls: [] },
    { id: "b.ts#C.go", exported: true, calls: ["b.ts#twice"] },
  ])
  expect(functions[0]).toMatchObject({ signature: "(n: number): number", externalCalls: ["abs"] })
  expect(functions[2]!.notTargetable).toContain("method")
})

test("every rule finds its place in the fixtures", async () => {
  const { files } = await analyze(FIXTURES, "src/arrays.ts", rules)
  const found = files[0]!.opportunities.map((o) => `${o.functionId.split("#")[1]} ${o.ruleId}`)
  expect(found).toEqual([
    "adultNames array/fuse-map-filter",
    "priced array/fuse-map-filter",
    "countAdults array/filter-length",
    "shareOfAdults array/filter-length",
    "firstAdult array/filter-first",
    "byId object/spread-in-reduce",
    "common collection/includes-in-loop",
    "slug string/split-join",
    "week constant/fold",
  ])
})

test("the shape of a function ignores comments and layout, and nothing else", async () => {
  const shape = async (text: string): Promise<string> => {
    await using project = await temporaryProject({ "a.ts": text })
    return (await analyze(project.root, "a.ts", rules)).files[0]!.functions[0]!.shapeHash
  }
  const plain = await shape("export function f(n: number) { return n + 1 }")
  expect(await shape("// why\nexport function f(n: number) {\n\n  return n + 1; // more\n}")).toBe(
    plain,
  )
  expect(await shape("export function f(n: number) { return n + 2 }")).not.toBe(plain)
})

test("a file with a syntax error is skipped with the reason", async () => {
  await using project = await temporaryProject({ "a.ts": "function (", "b.ts": "export {}" })
  const { files, skipped } = await analyze(project.root, ".", rules)
  expect(files.map((f) => f.file)).toEqual(["b.ts"])
  expect(skipped[0]).toMatchObject({ file: "a.ts", reason: expect.stringContaining("TS") })
})

test("dependencies and hidden folders are not entered", async () => {
  await using project = await temporaryProject({
    "src/a.ts": "export {}",
    "node_modules/x/index.ts": "export {}",
    ".cache/b.ts": "export {}",
    "src/types.d.ts": "export {}",
  })
  const { files } = await analyze(project.root, ".", rules)
  expect(files.map((f) => f.file)).toEqual(["src/a.ts"])
})

describe("the project root", () => {
  test("nothing outside is read, by path or through a link", async () => {
    await using outside = await temporaryProject({ "secret.ts": "export {}" })
    await using project = await temporaryProject({ "a.ts": "export {}" })
    await expect(analyze(project.root, "..", rules)).rejects.toThrow("outside")
    await expect(analyze(project.root, join(outside.root, "secret.ts"), rules)).rejects.toThrow(
      "outside",
    )
    await mkdir(join(project.root, "in"))
    await symlink(outside.root, join(project.root, "in", "link"), "junction")
    await expect(analyze(project.root, "in/link/secret.ts", rules)).rejects.toThrow("outside")
    expect((await analyze(project.root, ".", rules)).files.map((f) => f.file)).toEqual(["a.ts"])
  })
})

test("replaced text is what gets checked, and the real text comes back", async () => {
  await using project = await temporaryProject({ "a.ts": "export const n: number = 1" })
  // A path that is spelled differently must still name the same file.
  const file = join(project.root, "x", "..", "a.ts").replace("a.ts", "") + "a.ts"
  const program = new Project([`${project.root}/./a.ts`])
  const replaced = program.withText(file, 'export const n: number = "no"', () =>
    program.errors(file),
  )
  expect(replaced).toEqual([expect.stringContaining("TS2322")])
  expect(program.errors(file)).toEqual([])
})

test("analyzing twice leaves the same records", async () => {
  await using project = await temporaryProject({
    "a.ts": "export const f = (xs: number[]) => xs.filter((x) => x > 1).length",
  })
  using akasha = new Akasha(project.root)
  const first = await akasha.analyze(".")
  const counts = akasha.counts()
  expect(counts).toMatchObject({ functions: 1, opportunities: 1 })
  expect(await akasha.analyze(".")).toEqual(first)
  expect(akasha.counts()).toEqual(counts)
})

test("the tree holds real nodes with their source ranges", async () => {
  await using project = await temporaryProject({
    "a.ts": "export function f(n: number) {\n  return n + 1\n}",
  })
  using akasha = new Akasha(project.root)
  const { trees } = await akasha.inspect("a.ts")
  const tree = trees["a.ts#f"]!
  const find = (node: AstNode, kind: string): AstNode | undefined =>
    node.kind === kind ? node : node.children.map((c) => find(c, kind)).find(Boolean)
  expect(tree).toMatchObject({ kind: "FunctionDeclaration", label: "f" })
  expect(find(tree, "BinaryExpression")).toMatchObject({
    label: "+",
    range: { line: 2, column: 10, endLine: 2 },
  })
  expect(find(tree, "NumericLiteral")?.label).toBe("1")
})
