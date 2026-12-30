#!/usr/bin/env bun
/**
 * Lists places in the source that are worth timing: patterns that are often slow, found by
 * reading the text. A hit is a place to measure, not a finding; most hits are fine.
 *
 *   bun .agents/skills/bunny-perf-survey/scripts/survey.ts [path ...] [--json]
 *
 * With no path it reads the source of every package and app.
 */
import { relative, resolve } from "node:path"
import { Glob } from "bun"

const ROOT = resolve(import.meta.dir, "../../../..")

export interface Hit {
  readonly file: string
  readonly line: number
  readonly kind: Kind
  readonly text: string
}

export type Kind =
  | "awaited-io-in-loop"
  | "process-in-loop"
  | "blocking-call"
  | "sync-work-in-loop"
  | "regexp-in-loop"
  | "json-round-trip"
  | "array-rescan-in-loop"

export const WHY: Readonly<Record<Kind, string>> = {
  "awaited-io-in-loop":
    "File or network calls awaited one after another. If each is independent, a bounded number at once is usually several times faster.",
  "process-in-loop":
    "A program started per item. Start-up is milliseconds each; one program for the whole list, or none, is cheaper.",
  "blocking-call":
    "A synchronous file or process call. Inside a server or worker it stops every other request for its duration.",
  "sync-work-in-loop":
    "A synchronous built-in (compression, hashing, a file call) per item. Its asynchronous form runs off the main thread, so several items can go at once.",
  "regexp-in-loop":
    "A regular expression built per iteration. Build it once outside the loop unless it depends on the item.",
  "json-round-trip":
    "JSON.parse(JSON.stringify(x)) as a copy. structuredClone, or copying only what changes, costs less.",
  "array-rescan-in-loop":
    "A linear search of an array inside a loop: quadratic in the worst case. A Set or Map built once is linear.",
}

const LOOP =
  /^\s*(?:for\s+await\s*\(|for\s*\(|while\s*\(|do\s*\{)|\.(?:forEach|map|filter|flatMap)\(\s*async\b/
const AWAITED_IO =
  /\bawait\b[^;]*\b(?:stat|lstat|realpath|readFile|writeFile|readdir|access|mkdir|rm|unlink|rename|copyFile|fetch)\(|\bawait\b[^;]*\bBun\.(?:file|write)\(/
const PROCESS = /\bBun\.spawn(?:Sync)?\(|\b(?:execFile|execFileSync|spawnSync|execSync)\(/
const BLOCKING =
  /\b(?:readFileSync|writeFileSync|readdirSync|statSync|lstatSync|existsSync|execSync|execFileSync|spawnSync)\(|\bBun\.spawnSync\(/
const SYNC_WORK = /\b\w+Sync\(/
const REGEXP = /\bnew RegExp\(/
const ROUND_TRIP = /JSON\.parse\(\s*JSON\.stringify\(/
const RESCAN = /\.(?:includes|indexOf|find|findIndex|some)\(/

/** Lines of a comment or a string-only line say nothing about what runs. */
const isCode = (line: string): boolean => {
  const trimmed = line.trim()
  return (
    trimmed !== "" &&
    !trimmed.startsWith("//") &&
    !trimmed.startsWith("*") &&
    !trimmed.startsWith("/*")
  )
}

const depthChange = (line: string): number => {
  let change = 0
  for (const char of line) {
    if (char === "{") change++
    else if (char === "}") change--
  }
  return change
}

/**
 * Reads one file. Loops are followed by brace depth, which is wrong for a brace inside a
 * string or a loop body without braces: good enough to point at a place, no more.
 */
export function surveySource(file: string, source: string, blockingMatters: boolean): Hit[] {
  const hits: Hit[] = []
  /** Brace depths at which a loop opened and is still open. */
  const loops: number[] = []
  let depth = 0
  const lines = source.split("\n")
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!
    if (!isCode(line)) continue
    const add = (kind: Kind): void => {
      hits.push({ file, line: index + 1, kind, text: line.trim().slice(0, 140) })
    }
    const inLoop = loops.length > 0
    if (inLoop && AWAITED_IO.test(line)) add("awaited-io-in-loop")
    if (inLoop && PROCESS.test(line)) add("process-in-loop")
    if (inLoop && SYNC_WORK.test(line) && !PROCESS.test(line)) add("sync-work-in-loop")
    if (inLoop && REGEXP.test(line)) add("regexp-in-loop")
    if (inLoop && loops.length > 1 && RESCAN.test(line)) add("array-rescan-in-loop")
    if (blockingMatters && BLOCKING.test(line)) add("blocking-call")
    if (ROUND_TRIP.test(line)) add("json-round-trip")

    const opensLoop = LOOP.test(line)
    const before = depth
    depth += depthChange(line)
    if (opensLoop && depth > before) loops.push(before)
    while (loops.length > 0 && depth <= loops.at(-1)!) loops.pop()
  }
  return hits
}

/** Code that runs once at a prompt may block; code inside a server or worker should not. */
const blockingMatters = (file: string): boolean =>
  !/^(?:packages\/cli|tools|apps\/website|apps\/examples)\//.test(file) &&
  !/\/(?:bin|scripts)\//.test(file)

async function sourceFiles(targets: readonly string[]): Promise<string[]> {
  const patterns =
    targets.length > 0
      ? targets.map((target) =>
          target.endsWith(".ts") ? target : `${target.replace(/\/$/, "")}/**/*.ts`,
        )
      : ["packages/*/src/**/*.ts", "apps/*/src/**/*.ts"]
  const files = new Set<string>()
  for (const pattern of patterns) {
    for await (const file of new Glob(pattern).scan({ cwd: ROOT })) {
      const path = file.replaceAll("\\", "/")
      if (/(?:__tests__|\/test\/|\.test\.ts$|\.d\.ts$|node_modules|\/fixtures\/)/.test(path))
        continue
      if (path.endsWith("registry/snapshot.ts")) continue // Generated: other files, as text.
      files.add(path)
    }
  }
  return [...files].sort()
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  const json = args.includes("--json")
  const targets = args
    .filter((arg) => arg !== "--json")
    .map((arg) => relative(ROOT, resolve(arg)).replaceAll("\\", "/"))
  const files = await sourceFiles(targets)
  const hits: Hit[] = []
  for (const file of files) {
    hits.push(
      ...surveySource(file, await Bun.file(resolve(ROOT, file)).text(), blockingMatters(file)),
    )
  }
  if (json) {
    console.log(JSON.stringify({ files: files.length, hits }, null, 2))
  } else {
    for (const kind of Object.keys(WHY) as Kind[]) {
      const found = hits.filter((hit) => hit.kind === kind)
      if (found.length === 0) continue
      console.log(`\n${kind} (${found.length})\n  ${WHY[kind]}`)
      for (const hit of found) console.log(`  ${hit.file}:${hit.line}  ${hit.text}`)
    }
    console.log(
      `\n${files.length} files read, ${hits.length} places to time. None is a finding until measured.`,
    )
  }
}
