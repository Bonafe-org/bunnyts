#!/usr/bin/env bun
/**
 * Lists the upstream (Hyper) commits BunnyTS has not reviewed, with the facts a decision needs.
 *
 * Usage:
 *   bun .agents/skills/bunny-upstream-triage/scripts/upstream-commits.ts
 *   bun .agents/skills/bunny-upstream-triage/scripts/upstream-commits.ts --json
 *   bun .agents/skills/bunny-upstream-triage/scripts/upstream-commits.ts --clone ../hyper-upstream
 *
 * Upstream is read from a separate clone (default `../hyper-upstream`, made on first run), so
 * nothing from it enters this repository. The clone's push URL is disabled: this project never
 * sends anything upstream. It only reports; deciding is the reader's job. The wording hints
 * come from the commit message and the lines it adds to upstream's changelog, not from the code.
 */

import { existsSync } from "node:fs"
import { join, resolve } from "node:path"
import { rewritePath } from "../../../../tools/rebrand.ts"

const UPSTREAM_URL = "https://github.com/pontusab/hyper"
/** This repository's root, so the script works from any directory. */
const ROOT = resolve(import.meta.dir, "../../../..")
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
  readonly inLedger: boolean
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

function git(cwd: string, ...args: string[]): string {
  const result = Bun.spawnSync(["git", ...args], {
    cwd,
    env: { ...process.env, TZ: "UTC" },
    stdout: "pipe",
    stderr: "pipe",
  })
  if (result.exitCode !== 0) {
    throw new Error(`git ${args.join(" ")} failed in ${cwd}:\n${result.stderr.toString()}`)
  }
  return result.stdout.toString()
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

function localChanges(): LocalChanges {
  const byPath = new Map<string, number>()
  const byArea = new Map<string, number>()
  const log = git(ROOT, "log", "--name-only", "--format=%x00", `${REBRAND_COMMIT}..HEAD`)
  for (const commit of log.split("\0")) {
    const paths = commit.split("\n").filter(Boolean)
    for (const path of paths) byPath.set(path, (byPath.get(path) ?? 0) + 1)
    for (const name of new Set(paths.map(area))) {
      if (name) byArea.set(name, (byArea.get(name) ?? 0) + 1)
    }
  }
  return { byPath, byArea }
}

/** The lines a commit adds to upstream's changelog: often franker than its title. */
function changelogAdditions(clone: string, sha: string): string {
  return git(clone, "show", "--format=", "--unified=0", sha, "--", "CHANGELOG.md")
    .split("\n")
    .filter((line) => line.startsWith("+") && !line.startsWith("+++"))
    .join("\n")
}

function readCommit(
  clone: string,
  sha: string,
  ledger: string,
  changed: LocalChanges,
): UpstreamCommit {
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
      existsHere: existsSync(join(ROOT, path)),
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
  return {
    sha,
    date,
    subject,
    inLedger: ledger.includes(sha.slice(0, 7)),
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

function report(commits: readonly UpstreamCommit[]): string {
  if (commits.length === 0) return "Upstream has no commit after the fork point."
  const lines = [`${commits.length} upstream commit(s) after the fork point, oldest first.`, ""]
  for (const commit of commits) {
    const flags = [
      commit.inLedger ? "in ledger" : "NOT in ledger",
      commit.securityHint && "security wording",
      commit.breakingHint && "breaking wording",
    ].filter(Boolean)
    const diverged = commit.files.filter((file) => file.localCommits > 0)
    const missing = commit.files.filter((file) => file.status !== "A" && !file.existsHere)
    lines.push(
      `## ${commit.sha.slice(0, 8)} ${commit.date} — ${commit.subject}`,
      `- ${flags.join(", ")}`,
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
    )
  }
  return lines.join("\n")
}

const clone = resolve(option("--clone") ?? join(ROOT, "../hyper-upstream"))
const ledger = await Bun.file(join(ROOT, LEDGER)).text()
prepareClone(clone)
const changed = localChanges()
const commits = git(clone, "rev-list", "--reverse", `${forkPoint(ledger)}..origin/main`)
  .split("\n")
  .filter(Boolean)
  .map((sha) => readCommit(clone, sha, ledger, changed))

console.log(process.argv.includes("--json") ? JSON.stringify(commits, null, 2) : report(commits))
