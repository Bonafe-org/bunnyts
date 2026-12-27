#!/usr/bin/env bun
/** EXP-0005: four codemod engines on the same corpus, for correctness and then for time. */

import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import ts from "typescript"
import { CORPUS } from "./codemod/corpus.ts"
import { type Variant, printRecord, runExperiment, writeRecord } from "./experiment.ts"

const FILES = Number(process.env.LAB_FILES ?? 300)
const BLOCKS = Number(process.env.LAB_BLOCKS ?? 12)
const SEED = Number(process.env.LAB_SEED ?? 20261227)
const PUTOUT = "42.33.0"
const ENGINES = join(import.meta.dir, "codemod")

const work = await mkdtemp(join(tmpdir(), "exp-0005-"))
const ours = process.env.PUTOUT_DIR === undefined
const putoutDir = process.env.PUTOUT_DIR ?? join(work, "putout")

function exec(args: readonly string[], cwd: string): string {
  const env = { ...process.env, PUTOUT_DIR: putoutDir }
  const proc = Bun.spawnSync([process.execPath, ...args], { cwd, env })
  return `${proc.stdout}${proc.stderr}`
}

if (ours) {
  await mkdir(putoutDir)
  await Bun.write(join(putoutDir, "package.json"), `{"private":true}`)
  exec(["add", `putout@${PUTOUT}`], putoutDir)
}

const lintConfig = `[lint]
plugins = [${JSON.stringify(join(ENGINES, "lint-plugin.ts").replaceAll("\\", "/"))}]
[lint.rules]
"codemod/hyper" = "error"
`
const engines = {
  lint: { description: "a rule for bun lint --fix", args: ["lint", "--no-script", "--fix", "src"] },
  typescript: {
    description: "TypeScript language service rename",
    args: [join(ENGINES, "typescript.ts")],
  },
  putout: { description: `Putout ${PUTOUT} plugin`, args: [join(ENGINES, "putout.ts")] },
  text: { description: "find and replace", args: [join(ENGINES, "text.ts")] },
}

/** A project whose `src/` holds `count` files, taken from the corpus in turn. */
async function project(name: string, count: number): Promise<string> {
  const cwd = join(work, name)
  await rm(cwd, { recursive: true, force: true })
  await Bun.write(join(cwd, "bunfig.toml"), lintConfig)
  await Bun.write(join(cwd, "package.json"), `{"private":true,"type":"module"}`)
  await Promise.all(
    Array.from({ length: count }, (_, i) =>
      Bun.write(join(cwd, "src", `case-${i}.tsx`), CORPUS[i % CORPUS.length]?.input ?? ""),
    ),
  )
  return cwd
}

const read = (cwd: string, i: number) => Bun.file(join(cwd, "src", `case-${i}.tsx`)).text()

/** The syntax tree as text: two sources with the same one differ only in layout and style. */
function shape(source: string): string {
  const write = (node: ts.Node): string => {
    if (ts.isParenthesizedExpression(node)) return write(node.expression)
    const text = ts.isIdentifier(node) || ts.isLiteralExpression(node) ? node.text : ""
    const jsx = ts.isJsxText(node) ? node.text.trim() : ""
    const parts: string[] = []
    ts.forEachChild(node, (child) => void parts.push(write(child)))
    return `${node.kind}${JSON.stringify(text + jsx)}(${parts.join()})`
  }
  return write(ts.createSourceFile("a.tsx", source, ts.ScriptTarget.Latest, true))
}
const correctness: Record<string, Record<string, string>> = {}
for (const [id, { args }] of Object.entries(engines)) {
  const cwd = await project(`correct-${id}`, CORPUS.length)
  const log = exec(args, cwd)
  const actual = await Promise.all(CORPUS.map((_, i) => read(cwd, i)))
  correctness[id] = Object.fromEntries(
    CORPUS.map((c, i) => [
      c.name,
      actual[i] === c.expected
        ? "exact"
        : shape(actual[i] ?? "") === shape(c.expected)
          ? "reformatted"
          : "wrong",
    ]),
  )
  if (process.env.LAB_VERBOSE) {
    CORPUS.forEach((c, i) => {
      if (actual[i] !== c.expected) console.log(`--- ${id}: ${c.name}\n${actual[i]}`)
    })
    if (Object.values(correctness[id] ?? {}).includes("wrong")) console.log(log.slice(0, 1500))
  }
}
console.table(correctness)
for (const [id, results] of Object.entries(correctness)) {
  const count = (kind: string) => Object.values(results).filter((r) => r === kind).length
  console.log(
    `${id}: ${count("exact")} exact, ${count("reformatted")} reformatted, ${count("wrong")} wrong`,
  )
}
if (process.env.LAB_CORRECTNESS_ONLY) {
  await rm(work, { recursive: true, force: true })
  process.exit(0)
}

const record = await runExperiment({
  id: "EXP-0005",
  title: `Time to migrate ${FILES} files, by codemod engine`,
  hypothesis:
    "A bun lint rule is as correct as the TypeScript and Putout versions on the corpus, and faster.",
  unit: "ms",
  baseline: "lint",
  variants: Object.entries(engines).map(([id, { description, args }]): Variant => ({
    id,
    description,
    trial: async () => {
      const cwd = await project(`time-${id}`, FILES)
      const started = Bun.nanoseconds()
      exec(args, cwd)
      return (Bun.nanoseconds() - started) / 1e6
    },
  })),
  blocks: BLOCKS,
  warmupTrials: 1,
  seed: SEED,
  parameters: { files: FILES, putout: PUTOUT, measures: "whole process, start to exit" },
})
printRecord(record)
const out = process.env.LAB_OUT
  ? resolve(process.env.LAB_OUT, "EXP-0005.json")
  : resolve(import.meta.dir, "../../docs/experiments/results/EXP-0005.json")
await writeRecord({ ...record, correctness } as typeof record, out)
console.log(`wrote ${out}`)
await rm(work, { recursive: true, force: true })
