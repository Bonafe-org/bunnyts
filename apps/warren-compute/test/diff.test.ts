/** `repository.diff` on the TypeScript backend. */
import { describe, expect, test } from "bun:test"
import { mkdir, rm } from "node:fs/promises"
import { join } from "node:path"
import type { BackendOutput, BackendStatus, ComputeBackend } from "../src/backend.ts"
import { TypeScriptBackend } from "../src/typescript/backend.ts"
import {
  commitAll,
  computeRequest,
  failureOf,
  git,
  live,
  registryFor,
  repository,
  run,
  workspace,
  writeFiles,
} from "./helpers.ts"

interface Diff {
  head: string | null
  branch: string | null
  entries: { status: string; path: string; previousPath?: string }[]
}

const diff = async (
  root: string,
  input: Record<string, unknown> = {},
  extra: Record<string, unknown> = {},
): Promise<{ output: Diff; truncated: boolean }> => {
  const result = await run(root, "repository.diff", input, extra)
  return { output: result.output as unknown as Diff, truncated: result.truncated }
}

const BODY = Array.from({ length: 20 }, (_, i) => `line ${i} of a file that will move`).join("\n")

/** One commit, then every kind of change left uncommitted. Returns the commit id. */
async function changed(root: string): Promise<string> {
  await writeFiles(root, {
    "keep.txt": "same\n",
    "mod.txt": "before\n",
    "del.txt": "going\n",
    "dir/old.txt": BODY,
  })
  const first = commitAll(root, "first")
  await writeFiles(root, {
    "mod.txt": "after\n",
    "added.txt": "staged\n",
    "untracked.txt": "new\n",
  })
  await rm(join(root, "del.txt"))
  git(root, "mv", "dir/old.txt", "dir/new.txt")
  git(root, "add", "added.txt")
  return first
}

const CHANGES: Diff["entries"] = [
  { status: "added", path: "added.txt" },
  { status: "deleted", path: "del.txt" },
  { status: "renamed", path: "dir/new.txt", previousPath: "dir/old.txt" },
  { status: "modified", path: "mod.txt" },
  { status: "added", path: "untracked.txt" },
]

describe("against HEAD", () => {
  test("reports added, modified, deleted, renamed and untracked files", async () => {
    await using ws = await repository()
    const first = await changed(ws.root)
    const { output, truncated } = await diff(ws.root)
    expect(truncated).toBe(false)
    expect(output).toEqual({ head: first, branch: "main", entries: CHANGES })
  })

  test("a clean work tree has no entries", async () => {
    await using ws = await repository({ "a.txt": "a" })
    const head = commitAll(ws.root, "first")
    expect((await diff(ws.root)).output).toEqual({ head, branch: "main", entries: [] })
  })

  test("ignored files are not reported", async () => {
    await using ws = await repository({ ".gitignore": "*.log\n" })
    commitAll(ws.root, "first")
    await writeFiles(ws.root, { "debug.log": "x", "new.txt": "x" })
    expect((await diff(ws.root)).output.entries).toEqual([{ status: "added", path: "new.txt" }])
  })

  test("before the first commit, everything present is added", async () => {
    await using ws = await repository({ "staged.txt": "a", "dir/untracked.txt": "b" })
    git(ws.root, "add", "staged.txt")
    expect((await diff(ws.root)).output).toEqual({
      head: null,
      branch: "main",
      entries: [
        { status: "added", path: "dir/untracked.txt" },
        { status: "added", path: "staged.txt" },
      ],
    })
  })

  test("a detached HEAD has no branch", async () => {
    await using ws = await repository({ "a.txt": "a" })
    const head = commitAll(ws.root, "first")
    git(ws.root, "checkout", "--quiet", "--detach")
    expect((await diff(ws.root)).output).toEqual({ head, branch: null, entries: [] })
  })

  test("a root below the top of the repository sees only its own files, relative to itself", async () => {
    await using ws = await repository({ "top.txt": "a", "sub/in.txt": "a" })
    commitAll(ws.root, "first")
    await writeFiles(ws.root, {
      "top.txt": "b",
      "new-top.txt": "x",
      "sub/in.txt": "b",
      "sub/deep/new.txt": "x",
    })
    const registry = await registryFor(ws.root)
    const result = await registry.execute(
      "t",
      computeRequest("repository.diff", { root: join(ws.root, "sub") }),
      live(),
    )
    expect((result.output as unknown as Diff).entries).toEqual([
      { status: "added", path: "deep/new.txt" },
      { status: "modified", path: "in.txt" },
    ])
  })

  test("maxResults cuts the list and says so", async () => {
    await using ws = await repository()
    await changed(ws.root)
    const { output, truncated } = await diff(ws.root, {}, { limits: { maxResults: 2 } })
    expect(output.entries).toEqual(CHANGES.slice(0, 2))
    expect(truncated).toBe(true)
  })
})

describe("against a base commit", () => {
  test("reports committed and uncommitted changes since the base", async () => {
    await using ws = await repository()
    const first = await changed(ws.root)
    const second = commitAll(ws.root, "second")
    await writeFiles(ws.root, { "later.txt": "untracked\n", "keep.txt": "no longer the same\n" })
    const expected = {
      head: second,
      branch: "main",
      entries: [
        CHANGES[0]!,
        CHANGES[1]!,
        CHANGES[2]!,
        { status: "modified", path: "keep.txt" },
        { status: "added", path: "later.txt" },
        CHANGES[3]!,
        CHANGES[4]!,
      ],
    }
    expect((await diff(ws.root, { base: first })).output).toEqual(expected)
    expect((await diff(ws.root, { base: first.slice(0, 7) })).output).toEqual(expected)
    // Against the newer commit only the uncommitted part remains.
    expect((await diff(ws.root, { base: second })).output.entries).toEqual([
      { status: "modified", path: "keep.txt" },
      { status: "added", path: "later.txt" },
    ])
  })

  test("a base that names no commit is refused", async () => {
    await using ws = await repository({ "a.txt": "a" })
    commitAll(ws.root, "first")
    const registry = await registryFor(ws.root)
    const failure = await failureOf(
      registry.execute(
        "t",
        computeRequest("repository.diff", { root: ws.root, base: "deadbeef" }),
        live(),
      ),
    )
    expect(failure.code).toBe("invalid_input")
    expect(failure.message).toBe("base is not a commit in this repository")
  })

  test("a base that is not a hex id never reaches a backend, so git is never run", async () => {
    await using ws = await repository({ "a.txt": "a" })
    commitAll(ws.root, "first")
    let calls = 0
    const spy: ComputeBackend = {
      name: "spy",
      async probe(): Promise<BackendStatus> {
        return { available: true, version: "1", capabilities: ["repository.diff"] }
      },
      async run(): Promise<BackendOutput> {
        calls++
        return { output: { head: null, branch: null, entries: [] }, truncated: false }
      },
    }
    const registry = await registryFor(ws.root, [spy])
    for (const base of [
      "HEAD",
      "main",
      "HEAD~1",
      "--output=stolen",
      "-h",
      "abc123",
      "ABCDEF1",
      "abcdef1 --all",
      "abcdef1\n",
      "a".repeat(41),
      "",
    ]) {
      const failure = await failureOf(
        registry.execute("t", computeRequest("repository.diff", { root: ws.root, base }), live()),
      )
      expect(failure.code).toBe("invalid_input")
    }
    expect(calls).toBe(0)
    // The spy does answer a request that passes, so the count above means something.
    await registry.execute("t", computeRequest("repository.diff", { root: ws.root }), live())
    expect(calls).toBe(1)
  })
})

describe("where git cannot answer", () => {
  test("a directory that is not a git work tree is invalid input", async () => {
    await using ws = await workspace()
    const registry = await registryFor(ws.root)
    const failure = await failureOf(
      registry.execute("t", computeRequest("repository.diff", { root: ws.root }), live()),
    )
    expect(failure.code).toBe("invalid_input")
    expect(failure.message).toBe("root is not a git work tree")
  })

  test("outside a work tree the root is refused, whatever the base", async () => {
    await using ws = await workspace()
    const registry = await registryFor(ws.root)
    const failure = await failureOf(
      registry.execute(
        "t",
        computeRequest("repository.diff", { root: ws.root, base: "deadbeef" }),
        live(),
      ),
    )
    expect(failure.code).toBe("invalid_input")
    expect(failure.message).toBe("root is not a git work tree")
  })

  test("the inside of .git is not a work tree", async () => {
    await using ws = await repository({ "a.txt": "a" })
    await mkdir(join(ws.root, ".git", "info"), { recursive: true })
    const registry = await registryFor(ws.root)
    const failure = await failureOf(
      registry.execute(
        "t",
        computeRequest("repository.diff", { root: join(ws.root, ".git") }),
        live(),
      ),
    )
    expect(failure.code).toBe("invalid_input")
  })

  test("without git the capability is unsupported", async () => {
    await using ws = await repository({ "a.txt": "a" })
    const registry = await registryFor(ws.root, [
      new TypeScriptBackend({ git: join(ws.root, "no-such-git") }),
    ])
    const failure = await failureOf(
      registry.execute("t", computeRequest("repository.diff", { root: ws.root }), live()),
    )
    expect(failure.code).toBe("unsupported")
  })
})
