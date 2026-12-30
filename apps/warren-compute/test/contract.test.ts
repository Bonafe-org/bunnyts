/**
 * What every backend must do for the shared contract. Run against the TypeScript backend
 * and against a separately written program behind the native runner; a real native
 * backend joins this list when it exists.
 */
import { describe, expect, test } from "bun:test"
import { symlink } from "node:fs/promises"
import { join } from "node:path"
import { ComputeFailure, ComputeResult } from "bunny-warren/compute"
import { type ComputeBackend, ComputeRegistry } from "../src/backend.ts"
import { TypeScriptBackend } from "../src/typescript/backend.ts"
import {
  commitAll,
  computeRequest,
  failureOf,
  fakeNative,
  hashRequest,
  HELLO_SHA256,
  live,
  registryFor as registryWith,
  repository,
  type Workspace,
  workspace,
  writeFiles,
} from "./helpers.ts"

const BACKENDS: Record<string, () => ComputeBackend> = {
  typescript: () => new TypeScriptBackend(),
  native: () => fakeNative("ok"),
}

const EMPTY_SHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"

for (const [name, make] of Object.entries(BACKENDS)) {
  describe(`contract: ${name}`, () => {
    const registryFor = async (root: string): Promise<ComputeRegistry> => {
      const registry = new ComputeRegistry({ backends: [make()], roots: [root] })
      await registry.refresh()
      return registry
    }

    test("offers content.hash", async () => {
      await using ws = await workspace()
      expect((await registryFor(ws.root)).capabilities()).toContain("content.hash")
    })

    test("hashes files, and says what a path is when it is not a file", async () => {
      await using ws = await workspace()
      const registry = await registryFor(ws.root)
      const result = await registry.execute(
        "t1",
        hashRequest(ws.root, ["a.txt", "empty.txt", "dir/b.txt", "missing.txt", "dir"]),
        new AbortController().signal,
      )
      expect(result.truncated).toBe(false)
      expect(result.provenance.backend).toBe(make().name)
      expect(result.provenance.fallback).toBeUndefined()
      expect(result.output).toEqual({
        algorithm: "sha256",
        files: [
          { path: "a.txt", sha256: HELLO_SHA256, bytes: 5 },
          { path: "empty.txt", sha256: EMPTY_SHA256, bytes: 0 },
          {
            path: "dir/b.txt",
            sha256: "3e23e8160039594a33894f6564e1b1348bbd7a0088d42c4acb73eeaed59c009d",
            bytes: 1,
          },
          { path: "missing.txt", error: "not_found" },
          { path: "dir", error: "not_a_file" },
        ],
      })
    })

    test("stops at maxResults and says so", async () => {
      await using ws = await workspace()
      const registry = await registryFor(ws.root)
      const result = await registry.execute(
        "t2",
        hashRequest(ws.root, ["a.txt", "empty.txt", "dir/b.txt"], { limits: { maxResults: 2 } }),
        new AbortController().signal,
      )
      expect(result.truncated).toBe(true)
      expect((result.output["files"] as unknown[]).length).toBe(2)
    })

    test("an already-cancelled request is refused as cancelled", async () => {
      await using ws = await workspace()
      const registry = await registryFor(ws.root)
      const cancelled = new AbortController()
      cancelled.abort()
      const failure = await registry
        .execute("t3", hashRequest(ws.root, ["a.txt"]), cancelled.signal)
        .catch((e: unknown) => e)
      expect(failure).toBeInstanceOf(ComputeFailure)
      expect((failure as ComputeFailure).code).toBe("cancelled")
    })
  })
}

describe("backends agree", () => {
  test("the same request gives the same output on both", async () => {
    await using ws = await workspace()
    const request = hashRequest(ws.root, ["dir/b.txt", "nope", "a.txt", "dir"])
    const outputs: unknown[] = []
    for (const make of Object.values(BACKENDS)) {
      const registry = new ComputeRegistry({ backends: [make()], roots: [ws.root] })
      await registry.refresh()
      outputs.push((await registry.execute("p", request, new AbortController().signal)).output)
    }
    expect(outputs[1]).toEqual(outputs[0])
  })
})

/**
 * The workloads beyond hashing. The stand-in native program does not implement them, so
 * only TypeScript is here; a native backend that offers them is added to this list and
 * must then give the same answers.
 */
const WORKLOAD_BACKENDS: Record<string, () => ComputeBackend> = {
  typescript: () => new TypeScriptBackend(),
}

const WORKLOADS = ["code.search", "filesystem.scan", "repository.diff"]

/** A commit, then one change of each kind, so every workload has something to say. */
async function project(): Promise<Workspace & { first: string }> {
  const ws = await repository({
    ".gitignore": "out/\n",
    "src/main.ts": "export const answer = 42\n",
    "src/util.ts": "export const twice = (n: number) => n * 2\n",
    "logo.png": new Uint8Array([137, 80, 78, 71, 0]),
  })
  const first = commitAll(ws.root, "first")
  await writeFiles(ws.root, {
    "src/main.ts": "export const answer = 43\n",
    "notes.md": "the answer changed\n",
    "out/bundle.js": "ignored answer\n",
  })
  return Object.assign(ws, { first })
}

const REQUESTS: Record<string, (root: string) => Record<string, unknown>> = {
  "code.search": (root) => ({ root, query: "answer" }),
  "filesystem.scan": (root) => ({ root }),
  "repository.diff": (root) => ({ root }),
}

for (const [name, make] of Object.entries(WORKLOAD_BACKENDS)) {
  describe(`workload contract: ${name}`, () => {
    test("offers every workload", async () => {
      await using ws = await project()
      const offered = (await registryWith(ws.root, [make()])).capabilities()
      for (const capability of WORKLOADS) expect(offered).toContain(capability)
    })

    test("filesystem.scan lists what git shows", async () => {
      await using ws = await project()
      const registry = await registryWith(ws.root, [make()])
      const result = await registry.execute(
        "t",
        computeRequest("filesystem.scan", { root: ws.root }),
        live(),
      )
      expect(ComputeResult.safeParse(result).success).toBe(true)
      expect(result.truncated).toBe(false)
      expect(result.provenance.backend).toBe(make().name)
      expect(result.output).toEqual({
        source: "git",
        files: [
          { path: ".gitignore", bytes: 5, binary: false },
          { path: "logo.png", bytes: 5, binary: true },
          { path: "notes.md", bytes: 19, binary: false },
          { path: "src/main.ts", bytes: 25, binary: false },
          { path: "src/util.ts", bytes: 42, binary: false },
        ],
      })
    })

    test("code.search finds lines, with position and preview", async () => {
      await using ws = await project()
      const registry = await registryWith(ws.root, [make()])
      const result = await registry.execute(
        "t",
        computeRequest("code.search", { root: ws.root, query: "answer" }),
        live(),
      )
      expect(ComputeResult.safeParse(result).success).toBe(true)
      expect(result.truncated).toBe(false)
      expect(result.output).toEqual({
        matches: [
          { path: "notes.md", line: 1, column: 5, preview: "the answer changed" },
          { path: "src/main.ts", line: 1, column: 14, preview: "export const answer = 43" },
        ],
        filesSearched: 4,
        filesSkipped: 1,
      })
    })

    test("repository.diff reports the work tree against HEAD and against a base", async () => {
      await using ws = await project()
      const registry = await registryWith(ws.root, [make()])
      const expected = {
        head: ws.first,
        branch: "main",
        entries: [
          { status: "added", path: "notes.md" },
          { status: "modified", path: "src/main.ts" },
        ],
      }
      for (const input of [{}, { base: ws.first }]) {
        const result = await registry.execute(
          "t",
          computeRequest("repository.diff", { root: ws.root, ...input }),
          live(),
        )
        expect(ComputeResult.safeParse(result).success).toBe(true)
        expect(result.truncated).toBe(false)
        expect(result.output).toEqual(expected)
      }
    })

    for (const capability of WORKLOADS) {
      test(`${capability} stops at maxResults and says so`, async () => {
        await using ws = await project()
        const registry = await registryWith(ws.root, [make()])
        const result = await registry.execute(
          "t",
          computeRequest(capability, REQUESTS[capability]!(ws.root), { limits: { maxResults: 1 } }),
          live(),
        )
        expect(result.truncated).toBe(true)
        const [list] = Object.values(result.output).filter(Array.isArray)
        expect(list).toHaveLength(1)
      })

      test(`${capability} keeps its output under maxOutputBytes`, async () => {
        await using ws = await project()
        await writeFiles(
          ws.root,
          Object.fromEntries(
            Array.from({ length: 60 }, (_, i) => [`gen/file-${i}.ts`, "export const answer = 0\n"]),
          ),
        )
        const registry = await registryWith(ws.root, [make()])
        const result = await registry.execute(
          "t",
          computeRequest(capability, REQUESTS[capability]!(ws.root), {
            limits: { maxOutputBytes: 2048 },
          }),
          live(),
        )
        expect(result.truncated).toBe(true)
        expect(Buffer.byteLength(JSON.stringify(result.output))).toBeLessThanOrEqual(2048)
      })

      test(`${capability}: an already-cancelled request is refused as cancelled`, async () => {
        await using ws = await project()
        const registry = await registryWith(ws.root, [make()])
        const cancelled = new AbortController()
        cancelled.abort()
        const failure = await failureOf(
          registry.execute(
            "t",
            computeRequest(capability, REQUESTS[capability]!(ws.root)),
            cancelled.signal,
          ),
        )
        expect(failure.code).toBe("cancelled")
      })

      test(`${capability}: a root that was not authorised is refused`, async () => {
        await using ws = await project()
        const registry = await registryWith(ws.root, [make()])
        const failure = await failureOf(
          registry.execute(
            "t",
            computeRequest(capability, REQUESTS[capability]!(ws.outside)),
            live(),
          ),
        )
        expect(failure.code).toBe("invalid_input")
        expect(failure.message).toBe("root is not an authorised directory")
      })
    }
  })
}

describe("workload backends agree", () => {
  test("the same requests give the same output on each", async () => {
    await using ws = await project()
    for (const capability of WORKLOADS) {
      const outputs: unknown[] = []
      for (const make of Object.values(WORKLOAD_BACKENDS)) {
        const registry = await registryWith(ws.root, [make()])
        const request = computeRequest(capability, REQUESTS[capability]!(ws.root))
        outputs.push((await registry.execute("p", request, live())).output)
      }
      for (const output of outputs) expect(output).toEqual(outputs[0])
    }
  })
})

describe("TypeScript backend path safety", () => {
  test("a symbolic link that leaves the root is refused", async () => {
    await using ws = await workspace()
    try {
      await symlink(join(ws.outside, "secret.txt"), join(ws.root, "link.txt"))
    } catch {
      return // Windows without the privilege to create links: nothing to test here.
    }
    const registry = new ComputeRegistry({ backends: [new TypeScriptBackend()], roots: [ws.root] })
    await registry.refresh()
    const failure = await registry
      .execute("s", hashRequest(ws.root, ["link.txt"]), new AbortController().signal)
      .catch((e: unknown) => e)
    expect((failure as ComputeFailure).code).toBe("invalid_input")
  })
})
