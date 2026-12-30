#!/usr/bin/env bun
/**
 * Lists the upstream (Hyper) commits BunnyTS has not reviewed, with the facts a decision needs.
 *
 * Usage:
 *   bun .agents/skills/bunny-upstream-triage/scripts/upstream-commits.ts
 *   bun .agents/skills/bunny-upstream-triage/scripts/upstream-commits.ts --json
 *   bun .agents/skills/bunny-upstream-triage/scripts/upstream-commits.ts --clone ../hyper-upstream
 *   bun .agents/skills/bunny-upstream-triage/scripts/upstream-commits.ts --ref HEAD
 *
 * BunnyTS is read at `origin/main`, fetched first, and not from the checkout: a branch cut
 * before the last review would show decided commits as new. `--ref` reads another commit.
 *
 * Upstream is read from a separate clone (default `hyper-upstream` beside the main checkout,
 * also when run from a linked worktree; made on first run), so
 * nothing from it enters this repository. The clone's push URL is disabled: this project never
 * sends anything upstream. It only reports; deciding is the reader's job. The wording hints
 * come from the commit message and the lines it adds to upstream's changelog, not from the code.
 */

import { existsSync } from "node:fs"
import { join, resolve } from "node:path"
import { rewritePath } from "../../../../tools/rebrand.ts"
import {
  type CommitState,
  type LedgerRow,
  type WorkInProgress,
  commitState,
  isOverdue,
  parseLedger,
  rowsFor,
  workOn,
} from "./ledger.ts"
import { git, mainCheckout, pathsAtRef, readAtRef } from "./repository.ts"

const UPSTREAM_URL = "https://github.com/pontusab/hyper"
/** This repository's root, so the script works from any directory. */
const ROOT = resolve(import.meta.dir, "../../../..")
const REPOSITORY = "Bonafe-org/bunnyts"
const LEDGER = "docs/upstream.md"
/** Regenerated or written by hand in every port, so a change to them here says nothing. */
const ALWAYS_REWRITTEN = new Set(["CHANGELOG.md", "bun.lock", "apps/website/lib/package-perf.json"])
/** The rebrand. A file changed here after it has diverged from upstream by more than names. */
const REBRAND_COMMIT = "39f4f05"

const SECURITY_HINT =
  /\b(secur\w*|vulnerab\w*|CVE-\d+|csrf|xss|inject\w*|traversal|timing[- ]safe|redact\w*|spoof\w*|bypass\w*|leak\w*|harden\w*|fail[- ]closed)\b/i
const BREAKING_HINT = /^[a-z]+(\([^)]*\))?!:|BREAKING/m

interface FileChange {
  /** `A`dded, `M`odified, `D`eleted or `R`enamed upstream. */
  readonly status: string
  readonly upstreamPath: string
  /** Where the file lives here, after the rename. */
  readonly path: string
  readonly existsHere: boolean
  /** BunnyTS commits that changed the file after the rebrand. Above zero, the patch may not apply. */
  readonly localCommits: number
}

interface UpstreamCommit {
  readonly sha: string
  readonly date: string
  readonly subject: string
  readonly state: CommitState
  /** The commit's rows in the ledger, one per part. */
  readonly rows: readonly LedgerRow[]
  /** Pending for longer than ADR 0002 allows. */
  readonly overdue: boolean
  /** Open pull requests and `port/*` branches that name the commit. */
  readonly inProgress: readonly string[]
  /** Security or breaking wording in the message or in the lines it adds to the changelog. */
  readonly securityHint: boolean
  readonly breakingHint: boolean
  readonly insertions: number
  readonly deletions: number
  /** `packages/<name>` and `apps/<name>` the commit touches, by their name here. */
  readonly areas: readonly string[]
  /** BunnyTS commits in each of those areas after the rebrand: new files there overlap too. */
  readonly localCommitsByArea: Readonly<Record<string, number>>
  readonly files: readonly FileChange[]
}

function option(name: string): string | undefined {
  const at = process.argv.indexOf(name)
  return at === -1 ? undefined : process.argv[at + 1]
}

/** Clones upstream on first use, fetches after that, and makes pushing from the clone impossible. */
function prepareClone(clone: string): void {
  if (!existsSync(clone)) {
    git(ROOT, "clone", "--quiet", UPSTREAM_URL, clone)
  } else {
    const origin = git(clone, "remote", "get-url", "origin").trim()
    if (!origin.replace(/\.git$/, "").endsWith("pontusab/hyper")) {
      throw new Error(`${clone} is a clone of ${origin}, not of ${UPSTREAM_URL}`)
    }
    git(clone, "fetch", "--quiet", "origin")
  }
  git(clone, "remote", "set-url", "--push", "origin", "DISABLED")
}

function forkPoint(ledger: string): string {
  const sha = /Fork point\s*\|\s*`([0-9a-f]{40})`/.exec(ledger)?.[1]
  if (!sha) throw new Error(`${LEDGER} does not name the fork point`)
  return sha
}

function area(path: string): string | undefined {
  return /^(packages|apps)\/[^/]+/.exec(path)?.[0]
}

interface LocalChanges {
  /** BunnyTS commits that changed each path after the rebrand. */
  readonly byPath: ReadonlyMap<string, number>
  /** BunnyTS commits that changed anything in each area after the rebrand. */
  readonly byArea: ReadonlyMap<string, number>
}

function localChanges(ref: string): LocalChanges {
  const byPath = new Map<string, number>()
  const byArea = new Map<string, number>()
  const log = git(ROOT, "log", "--name-only", "--format=%x00", `${REBRAND_COMMIT}..${ref}`)
  for (const commit of log.split("\0")) {
    const paths = commit.split("\n").filter(Boolean)
    for (const path of paths) byPath.set(path, (byPath.get(path) ?? 0) + 1)
    for (const name of new Set(paths.map(area))) {
      if (name) byArea.set(name, (byArea.get(name) ?? 0) + 1)
    }
  }
  return { byPath, byArea }
}

interface OpenWork {
  readonly items: readonly WorkInProgress[]
  /** Why pull requests could not be read. The report says so: silence would mean "none". */
  readonly problem?: string
}

function openWork(): OpenWork {
  const refs = git(ROOT, "for-each-ref", "--format=%(refname:short)", "refs/heads", "refs/remotes")
  const items: WorkInProgress[] = refs
    .split("\n")
    .filter((name) => /(^|\/)port\//.test(name))
    .map((name) => ({ label: `branch ${name}`, text: name }))

  const fields = "number,title,headRefName,body"
  const command = ["gh", "pr", "list", "--repo", REPOSITORY, "--state", "open", "--limit", "200"]
  try {
    const result = Bun.spawnSync([...command, "--json", fields], { stdout: "pipe", stderr: "pipe" })
    if (result.exitCode !== 0) throw new Error(result.stderr.toString().trim())
    const pulls = JSON.parse(result.stdout.toString()) as {
      readonly number: number
      readonly title: string
      readonly headRefName: string
      readonly body: string
    }[]
    for (const { number, title, headRefName, body } of pulls) {
      items.push({
        label: `pull request ${number} (${title})`,
        text: `${title}\n${headRefName}\n${body}`,
      })
    }
    return { items }
  } catch (error) {
    return { items, problem: error instanceof Error ? error.message : String(error) }
  }
}

/** The lines a commit adds to upstream's changelog: often franker than its title. */
function changelogAdditions(clone: string, sha: string): string {
  return git(clone, "show", "--format=", "--unified=0", sha, "--", "CHANGELOG.md")
    .split("\n")
    .filter((line) => line.startsWith("+") && !line.startsWith("+++"))
    .join("\n")
}

interface LocalState {
  readonly rows: readonly LedgerRow[]
  readonly paths: ReadonlySet<string>
  readonly changed: LocalChanges
  readonly work: readonly WorkInProgress[]
}

function readCommit(clone: string, sha: string, local: LocalState): UpstreamCommit {
  const { changed } = local
  // The committer's date in UTC, so it compares with the review date in the ledger.
  const [date = "", subject = "", ...body] = git(
    clone,
    ...["-c", "log.date=format-local:%Y-%m-%d", "show", "-s", "--format=%cd%n%s%n%b", sha],
  )
    .trimEnd()
    .split("\n")
  const message = [subject, ...body, changelogAdditions(clone, sha)].join("\n")

  const files: FileChange[] = []
  for (const line of git(clone, "show", "--format=", "--name-status", "-M", sha).split("\n")) {
    const [status, first, second] = line.split("\t")
    const upstreamPath = second ?? first
    if (!status || !upstreamPath) continue
    const path = rewritePath(upstreamPath)
    files.push({
      status: status.charAt(0),
      upstreamPath,
      path,
      existsHere: local.paths.has(path),
      localCommits: ALWAYS_REWRITTEN.has(path) ? 0 : (changed.byPath.get(path) ?? 0),
    })
  }

  let insertions = 0
  let deletions = 0
  for (const line of git(clone, "show", "--format=", "--numstat", sha).split("\n")) {
    const [added, removed] = line.split("\t")
    insertions += Number(added) || 0
    deletions += Number(removed) || 0
  }

  const areas = [
    ...new Set(files.map((file) => area(file.path)).filter((name) => name !== undefined)),
  ]
  const rows = rowsFor(local.rows, sha)
  const state = commitState(rows)
  return {
    sha,
    date,
    subject,
    state,
    rows,
    overdue: isOverdue(state, date, new Date()),
    inProgress: state === "settled" ? [] : workOn(sha, local.work),
    securityHint: SECURITY_HINT.test(message),
    breakingHint: BREAKING_HINT.test(message),
    insertions,
    deletions,
    areas,
    localCommitsByArea: Object.fromEntries(
      areas.map((name) => [name, changed.byArea.get(name) ?? 0]),
    ),
    files,
  }
}

const STATE_LABEL: Readonly<Record<CommitState, string>> = {
  new: "NOT in ledger",
  pending: "pending",
  accepted: "accepted, not ported",
  settled: "settled",
}

function describeRow(row: LedgerRow): string {
  const part = row.part === undefined ? "" : `(${row.part}) `
  const commit = row.commit === undefined ? "" : ` in ${row.commit}`
  return `${part}${row.class}${commit}${row.readAgain ? ", read again on a condition" : ""}`
}

function describeCommit(commit: UpstreamCommit): string[] {
  const flags = [
    STATE_LABEL[commit.state],
    commit.overdue && "OVERDUE (ADR 0002: 30 days)",
    commit.securityHint && "security wording",
    commit.breakingHint && "breaking wording",
  ].filter(Boolean)
  const diverged = commit.files.filter((file) => file.localCommits > 0)
  const missing = commit.files.filter((file) => file.status !== "A" && !file.existsHere)
  return [
    `## ${commit.sha.slice(0, 8)} ${commit.date} — ${commit.subject}`,
    `- ${flags.join(", ")}`,
    ...(commit.rows.length > 0 ? [`- ledger: ${commit.rows.map(describeRow).join("; ")}`] : []),
    ...commit.inProgress.map((label) => `- ALREADY IN PROGRESS: ${label}`),
    `- ${commit.files.length} files, +${commit.insertions} -${commit.deletions}`,
    `- areas (BunnyTS commits there since the rebrand): ${
      commit.areas.map((name) => `${name} (${commit.localCommitsByArea[name]})`).join(", ") ||
      "(root)"
    }`,
    `- same files changed here since the rebrand: ${diverged.length} of ${commit.files.length}`,
    ...diverged
      .toSorted((a, b) => b.localCommits - a.localCommits)
      .slice(0, 15)
      .map((file) => `  - ${file.path} (${file.localCommits} commits here)`),
    `- changed upstream but absent here: ${missing.length}`,
    ...missing.slice(0, 15).map((file) => `  - ${file.path}`),
    "",
  ]
}

function report(commits: readonly UpstreamCommit[], head: string, problem?: string): string {
  const count = (state: CommitState): number => commits.filter((c) => c.state === state).length
  const open = commits.filter((commit) => commit.state !== "settled")
  const conditional = commits.filter(
    (commit) => commit.state === "settled" && commit.rows.some((row) => row.readAgain),
  )
  return [
    `Upstream main ${head}, compared with the ledger at BunnyTS ${ref}.`,
    `${commits.length} commit(s) after the fork point: ${count("new")} new, ${count("pending")} pending, ${count("accepted")} accepted but not ported, ${count("settled")} settled (not listed; see --json).`,
    ...(problem === undefined
      ? []
      : [`WARNING: open pull requests could not be read, check them by hand: ${problem}`]),
    ...conditional.map(
      (commit) => `Settled, to read again on a condition in its notes: ${commit.sha.slice(0, 7)}`,
    ),
    "",
    ...open.flatMap(describeCommit),
  ].join("\n")
}

const ref = option("--ref") ?? "origin/main"
const clone = resolve(option("--clone") ?? join(mainCheckout(ROOT), "../hyper-upstream"))
git(ROOT, "fetch", "--quiet", "origin")
prepareClone(clone)

const ledger = readAtRef(ROOT, ref, LEDGER)
const work = openWork()
const local: LocalState = {
  rows: parseLedger(ledger),
  paths: pathsAtRef(ROOT, ref),
  changed: localChanges(ref),
  work: work.items,
}
const head = git(clone, "rev-parse", "origin/main").trim()
const commits = git(clone, "rev-list", "--reverse", `${forkPoint(ledger)}..origin/main`)
  .split("\n")
  .filter(Boolean)
  .map((sha) => readCommit(clone, sha, local))

console.log(
  process.argv.includes("--json")
    ? JSON.stringify({ head, ref, pullRequestsUnread: work.problem, commits }, null, 2)
    : report(commits, head, work.problem),
)
