/** Git reads that do not depend on which branch or worktree the script runs in. */

import { dirname, resolve } from "node:path"

export function git(cwd: string, ...args: string[]): string {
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

/** The main checkout, also from a linked worktree, whose siblings are other worktrees. */
export function mainCheckout(cwd: string): string {
  const shared = git(cwd, "rev-parse", "--path-format=absolute", "--git-common-dir").trim()
  return resolve(dirname(shared))
}

/** A file as `ref` has it, whatever the checkout has. */
export function readAtRef(cwd: string, ref: string, path: string): string {
  return git(cwd, "show", `${ref}:${path}`)
}

export function pathsAtRef(cwd: string, ref: string): ReadonlySet<string> {
  return new Set(git(cwd, "ls-tree", "-r", "-z", "--name-only", "--full-tree", ref).split("\0"))
}
