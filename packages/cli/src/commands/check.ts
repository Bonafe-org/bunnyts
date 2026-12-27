/**
 * `bunny check` — every quality gate a project has, in one command for CI.
 *
 * Runs Bun's own linter, formatter, and type checker next to `bunny security`
 * and `bunny doctor`, at the same time, and exits with 1 if any of them failed.
 * It adds no rules of its own: each step is a command you can run by itself.
 */

import { fileURLToPath } from "node:url"
import { type ParsedArgs, boolFlag, isJson, stringFlag } from "../args.ts"
import { resolveEntry } from "../entry.ts"
import { createUI, resolveMode } from "../ui/index.ts"

const CLI_BIN = fileURLToPath(new URL("../bin.ts", import.meta.url))

interface Step {
  readonly id: string
  /** What to type to run this step alone. */
  readonly rerun: string
  readonly args: readonly string[]
}

export interface StepResult {
  readonly id: string
  readonly status: "pass" | "fail" | "skipped"
  readonly exitCode: number | null
  readonly durationMs: number
  readonly rerun: string
  /** What the step printed. Empty when it passed. */
  readonly output: string
}

const LINT: Step = { id: "lint", rerun: "bun lint --no-script", args: ["lint", "--no-script"] }
const FORMAT: Step = {
  id: "format",
  rerun: "bun fmt --no-script --check",
  args: ["fmt", "--no-script", "--check"],
}
const TYPES: Step = {
  id: "types",
  rerun: "bun check --no-script",
  args: ["check", "--no-script"],
}
const SECURITY: Step = {
  id: "security",
  rerun: "bunny security",
  args: [CLI_BIN, "security", "--no-color"],
}
const DOCTOR: Step = {
  id: "doctor",
  rerun: "bunny doctor --offline",
  args: [CLI_BIN, "doctor", "--offline", "--no-color"],
}

export const CHECK_STEPS: readonly Step[] = [LINT, FORMAT, TYPES, SECURITY, DOCTOR]

/** Steps that rewrite files under `--fix`. They run first, one after the other. */
const FIXES: readonly (readonly string[])[] = [
  ["lint", "--no-script", "--fix"],
  ["fmt", "--no-script"],
]

async function runBun(args: readonly string[]): Promise<{ code: number; output: string }> {
  const proc = Bun.spawn([process.execPath, ...args], {
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  })
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])
  return {
    code,
    output: [out, err]
      .map((text) => text.trim())
      .filter(Boolean)
      .join("\n"),
  }
}

async function runStep(step: Step, extra: readonly string[]): Promise<StepResult> {
  const started = performance.now()
  const { code, output } = await runBun([...step.args, ...extra])
  return {
    id: step.id,
    status: code === 0 ? "pass" : "fail",
    exitCode: code,
    durationMs: Math.round(performance.now() - started),
    rerun: step.rerun,
    output: code === 0 ? "" : output,
  }
}

export async function runCheck(args: ParsedArgs): Promise<number> {
  const mode = resolveMode(args.flags)
  const ui = createUI(mode)
  const json = isJson(args.flags)

  const known = CHECK_STEPS.map((step) => step.id)
  const skip = new Set(
    (stringFlag(args.flags, "skip") ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  )
  const unknown = [...skip].filter((id) => !known.includes(id))
  if (args.flags.skip === true || unknown.length > 0) {
    const message =
      unknown.length > 0 ? `Unknown step: ${unknown.join(", ")}` : "--skip needs a value"
    if (json) console.log(JSON.stringify({ error: message, steps: known }))
    else ui.error(message, { hint: `Steps: ${known.join(", ")}` })
    return 2
  }

  if (boolFlag(args.flags, "fix")) {
    // What can't be fixed is reported by the steps below.
    for (const fix of FIXES) await runBun(fix)
  }

  // A library or a frontend package has no app to audit. A named entry must exist.
  const entry = await resolveEntry(args.positional)
  const steps = await Promise.all(
    CHECK_STEPS.map((step): Promise<StepResult> => {
      const nothingToAudit = step === SECURITY && !entry && args.positional.length === 0
      if (skip.has(step.id) || nothingToAudit) {
        return Promise.resolve({
          id: step.id,
          status: "skipped",
          exitCode: null,
          durationMs: 0,
          rerun: step.rerun,
          output: "",
        })
      }
      return runStep(step, step === SECURITY ? args.positional : [])
    }),
  )
  const failed = steps.filter((step) => step.status === "fail")

  if (json) {
    console.log(JSON.stringify({ ok: failed.length === 0, steps }, null, 2))
    return failed.length === 0 ? 0 : 1
  }

  const s = ui.out
  for (const step of failed) {
    console.log(`${s.bold(step.id)}  ${s.dim(step.rerun)}\n\n${step.output}\n`)
  }
  for (const step of steps) {
    const badge =
      step.status === "pass"
        ? s.green(`${s.sym.ok} PASS`)
        : step.status === "fail"
          ? s.red(`${s.sym.fail} FAIL`)
          : s.dim("- SKIP")
    const time = step.status === "skipped" ? "" : s.dim(`${step.durationMs}ms`)
    console.log(`  ${badge}  ${step.id.padEnd(10)} ${time}`)
  }
  return failed.length === 0 ? 0 : 1
}
