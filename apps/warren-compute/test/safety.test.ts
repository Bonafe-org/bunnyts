/**
 * What the workloads must never do: read outside the root, repeat what is there, or keep
 * running after they were told to stop.
 */
import { describe, expect, test } from "bun:test"
import { symlink } from "node:fs/promises"
import { join } from "node:path"
import { GitUnavailable, runGit } from "../src/git.ts"
import {
  commitAll,
  computeRequest,
  failureOf,
  linkOutside,
  live,
  registryFor,
  repository,
  SECRET,
  workspace,
  writeFiles,
} from "./helpers.ts"

const LEAVING = ["../outside", "..", "/etc", "C:/Windows", "dir/../../outside", "dir\\..", "a\0b"]

describe("paths that leave the root", () => {
  test("a prefix that leaves the root is invalid input", async () => {
    await using ws = await workspace()
    const registry = await registryFor(ws.root)
    for (const prefix of LEAVING) {
      for (const [capability, input] of [
        ["filesystem.scan", { prefix }],
        ["filesystem.scan", { cursor: prefix }],
        ["code.search", { query: "read", prefix }],
        ["code.search", { query: "read", paths: [`${prefix}/secret.txt`] }],
      ] as const) {
        const failure = await failureOf(
          registry.execute("t", computeRequest(capability, { root: ws.root, ...input }), live()),
        )
        expect(failure.code).toBe("invalid_input")
        expect(failure.message).not.toContain(SECRET)
      }
    }
  })

  test("an exclude glob with a backslash or a NUL is refused", async () => {
    await using ws = await workspace()
    const registry = await registryFor(ws.root)
    for (const glob of ["dir\\*", "a\0b", ""]) {
      const failure = await failureOf(
        registry.execute(
          "t",
          computeRequest("filesystem.scan", { root: ws.root, exclude: [glob] }),
          live(),
        ),
      )
      expect(failure.code).toBe("invalid_input")
    }
  })
})

for (const [name, make] of Object.entries({ git: repository, walk: workspace })) {
  describe(`links that leave the root (${name})`, () => {
    test("are not listed, not searched, and refused when named", async () => {
      await using ws = await make()
      await writeFiles(ws.root, { "inside.txt": "nothing to see\n" })
      const links = await linkOutside(ws)
      if (!links.file && !links.directory) return // The platform refuses links: nothing to test.
      const registry = await registryFor(ws.root)
      const seen: string[] = []

      const scanned = await registry.execute(
        "t",
        computeRequest("filesystem.scan", { root: ws.root }),
        live(),
      )
      const paths = (scanned.output["files"] as { path: string }[]).map((f) => f.path)
      expect(paths).toContain("inside.txt")
      expect(paths.filter((p) => p.startsWith("link"))).toEqual([])
      seen.push(JSON.stringify(scanned))

      for (const input of [{ query: "read" }, { query: "r..d", mode: "regex" }]) {
        const searched = await registry.execute(
          "t",
          computeRequest("code.search", { root: ws.root, ...input }),
          live(),
        )
        expect(searched.output["matches"]).toEqual([])
        seen.push(JSON.stringify(searched))
      }

      const prefixed = await registry
        .execute(
          "t",
          computeRequest("filesystem.scan", { root: ws.root, prefix: "inside.txt" }),
          live(),
        )
        .catch((e: unknown) => e)
      seen.push(String((prefixed as Error).message))

      const named = [
        ...(links.file ? ["link.txt"] : []),
        ...(links.directory ? ["linkdir/secret.txt"] : []),
      ]
      for (const path of named) {
        const failure = await failureOf(
          registry.execute(
            "t",
            computeRequest("code.search", { root: ws.root, query: "read", paths: [path] }),
            live(),
          ),
        )
        expect(failure.code).toBe("invalid_input")
        seen.push(failure.message)
      }
      if (links.directory) {
        for (const [capability, input] of [
          ["filesystem.scan", { prefix: "linkdir" }],
          ["code.search", { prefix: "linkdir", query: "read" }],
        ] as const) {
          const failure = await failureOf(
            registry.execute("t", computeRequest(capability, { root: ws.root, ...input }), live()),
          )
          expect(failure.code).toBe("invalid_input")
          seen.push(failure.message)
        }
      }
      for (const text of seen) expect(text).not.toContain(SECRET)
    })
  })
}

describe("links that stay inside the root", () => {
  test("a linked file is listed with the size of what it points to", async () => {
    await using ws = await workspace()
    try {
      await symlink(join(ws.root, "a.txt"), join(ws.root, "alias.txt"))
    } catch {
      return // Windows without the privilege to create links: nothing to test here.
    }
    const registry = await registryFor(ws.root)
    const scanned = await registry.execute(
      "t",
      computeRequest("filesystem.scan", { root: ws.root }),
      live(),
    )
    expect(scanned.output["files"]).toContainEqual({ path: "alias.txt", bytes: 5, binary: false })
  })
})

describe("repository.diff keeps to the root", () => {
  test("changes above a root that sits below the repository's top are not reported", async () => {
    await using ws = await repository({ "sub/in.txt": "a", "secret-plans.txt": "a" })
    commitAll(ws.root, "first")
    await writeFiles(ws.root, { "secret-plans.txt": "b", "other/new.txt": "x" })
    const registry = await registryFor(join(ws.root, "sub"))
    const result = await registry.execute(
      "t",
      computeRequest("repository.diff", { root: join(ws.root, "sub") }),
      live(),
    )
    expect(result.output["entries"]).toEqual([])
    expect(JSON.stringify(result)).not.toContain("secret-plans")
  })
})

describe("stopping", () => {
  // Each line costs the pattern about a million steps: slow enough to outlast a deadline,
  // quick enough that the check between lines is reached.
  const SLOW = { query: "(a+)+$", mode: "regex" }
  const slowFile = `${`${"a".repeat(20)}!\n`.repeat(3000)}`

  test("a deadline stops a slow search at the next line", async () => {
    await using ws = await workspace()
    await writeFiles(ws.root, { "slow.txt": slowFile })
    const registry = await registryFor(ws.root)
    const started = performance.now()
    const failure = await failureOf(
      registry.execute(
        "t",
        computeRequest("code.search", { root: ws.root, ...SLOW }, { deadlineMs: 300 }),
        live(),
      ),
    )
    expect(failure.code).toBe("deadline_exceeded")
    expect(failure.retryable).toBe(false)
    expect(performance.now() - started).toBeLessThan(5000)
  }, 20_000)

  test("cancelling stops a slow search", async () => {
    await using ws = await workspace()
    await writeFiles(ws.root, { "slow.txt": slowFile })
    const registry = await registryFor(ws.root)
    const cancel = new AbortController()
    const started = performance.now()
    const work = failureOf(
      registry.execute(
        "t",
        computeRequest("code.search", { root: ws.root, ...SLOW }),
        cancel.signal,
      ),
    )
    setTimeout(() => cancel.abort(), 200)
    expect((await work).code).toBe("cancelled")
    expect(performance.now() - started).toBeLessThan(5000)
  }, 20_000)

  const crowd = Object.fromEntries(
    Array.from({ length: 1500 }, (_, i) => [`d${i % 30}/f${i}.txt`, "x"]),
  )

  test("a deadline stops a long scan", async () => {
    await using ws = await workspace()
    await writeFiles(ws.root, crowd)
    const registry = await registryFor(ws.root)
    const request = computeRequest(
      "filesystem.scan",
      { root: ws.root },
      { deadlineMs: 2, limits: { maxResults: 10_000, maxOutputBytes: 196_608 } },
    )
    expect((await failureOf(registry.execute("t", request, live()))).code).toBe("deadline_exceeded")
  }, 30_000)

  test("cancelling stops a long scan, in a git work tree as well", async () => {
    for (const make of [workspace, repository]) {
      await using ws = await make()
      await writeFiles(ws.root, crowd)
      const registry = await registryFor(ws.root)
      const cancel = new AbortController()
      const work = failureOf(
        registry.execute(
          "t",
          computeRequest(
            "filesystem.scan",
            { root: ws.root },
            { limits: { maxResults: 10_000, maxOutputBytes: 196_608 } },
          ),
          cancel.signal,
        ),
      )
      setTimeout(() => cancel.abort(), 2)
      expect((await work).code).toBe("cancelled")
    }
  }, 60_000)
})

describe("the git helper", () => {
  test("stops git when its output passes the cap", async () => {
    await using ws = await repository({ "a.txt": "a" })
    const failure = await failureOf(
      runGit(["ls-files", "-z", "--others"], {
        program: "git",
        cwd: ws.root,
        signal: live(),
        maxBytes: 2,
      }),
    )
    expect(failure.code).toBe("resource_exhausted")
  })

  test("a program that cannot be started is reported as git being unavailable", async () => {
    await using ws = await workspace()
    const err = await runGit(["version"], {
      program: `${ws.root}/no-such-git`,
      cwd: ws.root,
      signal: live(),
    }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(GitUnavailable)
  })

  test("gives git none of this process's environment beyond what it needs to start", async () => {
    await using ws = await repository()
    process.env["WARREN_TEST_CANARY"] = "must-not-travel"
    try {
      // `git var -l` would print configuration; an alias reaching a shell shows the environment.
      const { stdout } = await runGit(["-c", "alias.env=!env", "env"], {
        program: "git",
        cwd: ws.root,
        signal: live(),
      })
      const env = stdout.toString("utf8")
      expect(env).not.toContain("must-not-travel")
      expect(env).toContain("GIT_TERMINAL_PROMPT=0")
      expect(env).toContain("GIT_CONFIG_NOSYSTEM=1")
      expect(env).toContain("GIT_OPTIONAL_LOCKS=0")
    } finally {
      delete process.env["WARREN_TEST_CANARY"]
    }
  })

  test("an already-aborted signal starts nothing", async () => {
    await using ws = await repository()
    const cancelled = new AbortController()
    cancelled.abort(new Error("stop"))
    const err = await runGit(["version"], {
      program: "git",
      cwd: ws.root,
      signal: cancelled.signal,
    }).catch((e: unknown) => e)
    expect((err as Error).message).toBe("stop")
  })
})
