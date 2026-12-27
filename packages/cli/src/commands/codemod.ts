/**
 * `bunny codemod <name>` — rewrite a project for a breaking change.
 *
 * Works out every change first, then writes. It refuses to run over uncommitted work, so
 * `git diff` afterwards shows exactly what it did. Running it again changes nothing.
 */

import { mkdir, rename } from "node:fs/promises"
import { dirname, join } from "node:path"
import { type ParsedArgs, boolFlag, isJson } from "../args.ts"
import { CODEMODS } from "../codemods/index.ts"
import { computeDiff, createUI, formatDiffHunks, resolveMode, suggest } from "../ui/index.ts"

export async function runCodemod(args: ParsedArgs): Promise<number> {
  const ui = createUI(resolveMode(args.flags))
  const s = ui.out
  const json = isJson(args.flags)
  const dryRun = boolFlag(args.flags, "dry-run", "n")
  const cwd = process.cwd()
  const available = Object.keys(CODEMODS)

  const [name] = args.positional
  if (name === undefined) {
    const list = available.map((id) => ({ name: id, summary: CODEMODS[id]?.summary ?? "" }))
    if (json) console.log(JSON.stringify(list, null, 2))
    else for (const codemod of list) console.log(`  ${s.cyan(codemod.name)}  ${codemod.summary}`)
    return 0
  }

  const fail = (error: string, code: number, hint?: string): number => {
    if (json) console.log(JSON.stringify({ error }))
    else ui.error(error, { ...(hint !== undefined && { hint }) })
    return code
  }
  const codemod = Object.hasOwn(CODEMODS, name) ? CODEMODS[name] : undefined
  if (!codemod) {
    const suggestions = suggest(name, available)
    return fail(
      `Unknown codemod "${name}"`,
      2,
      `Available: ${(suggestions.length ? suggestions : available).join(", ")}`,
    )
  }
  if (!dryRun && !boolFlag(args.flags, "force", "f") && hasUncommittedWork(cwd)) {
    return fail(
      "There are uncommitted changes",
      1,
      "Commit them first, so you can review or undo what the codemod does. --dry-run previews it, --force runs anyway.",
    )
  }

  const plan = await codemod.plan(cwd)
  const before = new Map<string, string>()
  for (const path of plan.writes.keys()) before.set(path, await Bun.file(join(cwd, path)).text())
  if (!dryRun) {
    for (const [path, text] of plan.writes) await Bun.write(join(cwd, path), text)
    for (const { from, to } of plan.moves) {
      await mkdir(dirname(join(cwd, to)), { recursive: true })
      await rename(join(cwd, from), join(cwd, to))
    }
  }

  const code = plan.failed.length > 0 ? 1 : 0
  if (json) {
    const { moves, notes, failed } = plan
    const changed = [...plan.writes.keys()]
    console.log(JSON.stringify({ codemod: name, dryRun, changed, moves, notes, failed }, null, 2))
    return code
  }

  if (plan.writes.size === 0 && plan.moves.length === 0 && code === 0) {
    console.log(`  ${s.green(s.sym.ok)} Nothing to change`)
    return 0
  }
  for (const [path, text] of plan.writes) {
    console.log(`  ${s.green("~")} ${path}`)
    if (!dryRun) continue
    const diff = computeDiff(before.get(path) ?? "", text)
    for (const line of formatDiffHunks(diff, s)) console.log(`    ${line}`)
  }
  for (const { from, to } of plan.moves) console.log(`  ${s.green(">")} ${from} -> ${to}`)
  for (const { path, message } of plan.failed) {
    console.log(`  ${s.red(s.sym.fail)} ${path}: ${message} (left alone)`)
  }
  if (plan.notes.length > 0) console.log(`\n${s.bold("Your turn")}`)
  for (const note of plan.notes) console.log(`  - ${note}`)
  if (dryRun) console.log(`\n${s.dim("Dry run: nothing was written.")}`)
  return code
}

function hasUncommittedWork(cwd: string): boolean {
  const git = Bun.spawnSync(["git", "status", "--porcelain"], { cwd })
  return git.success && git.stdout.length > 0
}
