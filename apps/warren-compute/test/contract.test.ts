/**
 * What every backend must do for the shared contract. Run against the TypeScript backend
 * and against a separately written program behind the native runner; a real native
 * backend joins this list when it exists.
 */
import { describe, expect, test } from "bun:test"
import { symlink } from "node:fs/promises"
import { join } from "node:path"
import { ComputeFailure } from "bunny-warren/compute"
import { type ComputeBackend, ComputeRegistry } from "../src/backend.ts"
import { TypeScriptBackend } from "../src/typescript/backend.ts"
import { fakeNative, hashRequest, HELLO_SHA256, workspace } from "./helpers.ts"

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
      expect((await registryFor(ws.root)).capabilities()).toEqual(["content.hash"])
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
