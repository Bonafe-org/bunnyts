/** `repository.diff`: what differs between a commit and the work tree, untracked files included. */
import { ComputeFailure } from "../../../../apps/warren/src/compute/domain.ts"
import {
  GitUnavailable,
  type GitOptions,
  nulFields,
  runGit,
} from "../../../../apps/warren-compute/src/git.ts"
import {
  comparePaths,
  isListable as reportable,
} from "../../../../apps/warren-compute/src/typescript/files.ts"
import { OutputBudget } from "../../../../apps/warren-compute/src/typescript/output.ts"
import type { Run } from "../../../../apps/warren-compute/src/typescript/runner.ts"

type Status = "added" | "modified" | "deleted" | "renamed"

interface Entry {
  readonly status: Status
  readonly path: string
  readonly previousPath?: string
}

/** One line of text git printed, or null when it failed. */
async function line(args: readonly string[], git: GitOptions): Promise<string | null> {
  const { exitCode, stdout } = await runGit(args, { ...git, maxBytes: 4096 })
  return exitCode === 0 ? stdout.toString("utf8").trim() : null
}

/** Entries of `git diff --name-status -z`: a status, then one path, or two for a rename. */
function parseNameStatus(fields: readonly string[]): Entry[] {
  const entries: Entry[] = []
  for (let i = 0; i < fields.length;) {
    const code = fields[i++]![0]
    const first = fields[i++]
    if (first === undefined) break
    if (code === "R" || code === "C") {
      const path = fields[i++]
      if (path === undefined) break
      if (!reportable(path)) continue
      if (code === "R" && reportable(first)) {
        entries.push({ status: "renamed", path, previousPath: first })
      } else entries.push({ status: "added", path })
      continue
    }
    if (!reportable(first)) continue
    const status = code === "A" ? "added" : code === "D" ? "deleted" : "modified"
    entries.push({ status, path: first })
  }
  return entries
}

interface StatusLine {
  readonly index: string
  readonly worktree: string
  readonly path: string
}

/** Entries of `git status --porcelain=v1 -z`: `XY path`, with the old path after a rename. */
function parseStatus(fields: readonly string[]): StatusLine[] {
  const lines: StatusLine[] = []
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i]!
    if (field.length < 4) continue
    const index = field[0]!
    const worktree = field[1]!
    lines.push({ index, worktree, path: field.slice(3) })
    if (index === "R" || index === "C" || worktree === "R" || worktree === "C") i++
  }
  return lines
}

export const repositoryDiff: Run = async (request, signal, context) => {
  const base = request.input["base"] as string | undefined
  const git: GitOptions = { program: context.git, cwd: request.input["root"] as string, signal }
  try {
    // Two answers on two lines; the second is where the root sits below the repository's top.
    const where = await line(["rev-parse", "--is-inside-work-tree", "--show-prefix"], git)
    const [insideWorkTree, below = ""] = (where ?? "").split("\n")
    if (insideWorkTree !== "true") {
      throw new ComputeFailure("invalid_input", "root is not a git work tree")
    }
    const [head, branch, baseCommit] = await Promise.all([
      line(["rev-parse", "--verify", "--quiet", "HEAD^{commit}"], git),
      line(["symbolic-ref", "--quiet", "--short", "HEAD"], git),
      base === undefined
        ? null
        : line(["rev-parse", "--verify", "--quiet", `${base}^{commit}`], git),
    ])
    if (base !== undefined && baseCommit === null) {
      throw new ComputeFailure("invalid_input", "base is not a commit in this repository")
    }
    const from = baseCommit ?? head

    const [diff, status] = await Promise.all([
      from === null
        ? null
        : runGit(
            ["diff", "--name-status", "-z", "-M", "--relative", "--no-ext-diff", from, "--"],
            git,
          ),
      runGit(
        ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames", "--", "."],
        git,
      ),
    ])
    if ((diff !== null && diff.exitCode !== 0) || status.exitCode !== 0) {
      throw new ComputeFailure("backend_failed", "git could not compare the work tree")
    }

    const entries = diff === null ? [] : parseNameStatus(nulFields(diff.stdout))
    for (const changed of parseStatus(nulFields(status.stdout))) {
      // With a commit to compare with, `git diff` covered everything but untracked files.
      // Without one, whatever is in the index or the work tree is new.
      const untracked = changed.index === "?"
      if (diff !== null ? !untracked : changed.worktree === "D") continue
      if (!changed.path.startsWith(below)) continue
      const path = changed.path.slice(below.length)
      if (reportable(path)) entries.push({ status: "added", path })
    }
    entries.sort((a, b) => comparePaths(a.path, b.path))

    const budget = new OutputBudget<Entry>(request.limits)
    const truncated = !entries.every((entry) => budget.add(entry))
    return { output: { head, branch, entries: budget.items }, truncated }
  } catch (err) {
    if (err instanceof GitUnavailable) {
      throw new ComputeFailure("unsupported", "git is not available")
    }
    throw err
  }
}
