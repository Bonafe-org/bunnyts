/**
 * The Blood program against the TypeScript backend: same requests, same answers.
 * Skipped unless the program was built (`blood build -o warren_compute` in ../blood) or
 * WARREN_COMPUTE_BLOOD names it.
 */
import { describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { mkdir, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { ComputeFailure, type ComputeRequest } from "bunny-warren/compute"
import { ComputeRegistry } from "../src/backend.ts"
import { NativeBackend } from "../src/native/runner.ts"
import { TypeScriptBackend } from "../src/typescript/backend.ts"
import { hashRequest, HELLO_SHA256, workspace } from "./helpers.ts"

const built = join(
  import.meta.dir,
  "..",
  "blood",
  process.platform === "win32" ? "warren_compute.exe" : "warren_compute",
)
const PROGRAM = process.env["WARREN_COMPUTE_BLOOD"] ?? (existsSync(built) ? built : undefined)

const blood = (): NativeBackend => new NativeBackend({ name: "blood", command: [PROGRAM!] })
const live = (): AbortSignal => new AbortController().signal

async function on(backend: "blood" | "typescript", root: string, request: ComputeRequest) {
  const registry = new ComputeRegistry({
    backends: [backend === "blood" ? blood() : new TypeScriptBackend()],
    roots: [root],
  })
  await registry.refresh()
  return registry.execute("parity", request, live())
}

describe.skipIf(PROGRAM === undefined)("Blood backend", () => {
  test("describes itself", async () => {
    expect(await blood().probe()).toEqual({
      available: true,
      version: "0.1.0",
      capabilities: ["content.hash"],
    })
  })

  test("is preferred when present, and the result says it ran", async () => {
    await using ws = await workspace()
    const registry = new ComputeRegistry({
      backends: [blood(), new TypeScriptBackend()],
      roots: [ws.root],
    })
    await registry.refresh()
    expect(registry.backends()).toEqual(["blood", "typescript"])
    const result = await registry.execute("p", hashRequest(ws.root, ["a.txt"]), live())
    expect(result.provenance.backend).toBe("blood")
    expect(result.provenance.fallback).toBeUndefined()
    expect(result.output["files"]).toEqual([{ path: "a.txt", sha256: HELLO_SHA256, bytes: 5 }])
  })

  test("gives the same output as TypeScript for the same requests", async () => {
    await using ws = await workspace()
    // Larger than one read chunk, every byte value, and a name outside ASCII.
    const big = new Uint8Array(300_000)
    for (let i = 0; i < big.length; i++) big[i] = (i * 31 + (i >> 8)) & 0xff
    await writeFile(join(ws.root, "big.bin"), big)
    await mkdir(join(ws.root, "deep", "er"), { recursive: true })
    await writeFile(join(ws.root, "deep", "er", "ação.txt"), "olá")
    await writeFile(join(ws.root, "with space.txt"), "x")

    const requests = [
      hashRequest(ws.root, ["a.txt", "empty.txt", "dir/b.txt", "big.bin"]),
      hashRequest(ws.root, ["deep/er/ação.txt", "with space.txt"]),
      hashRequest(ws.root, ["missing.txt", "dir", "dir/missing/deeper.txt", "a.txt/child"]),
      hashRequest(ws.root, ["a.txt", "empty.txt", "big.bin"], { limits: { maxResults: 2 } }),
      hashRequest(join(ws.root, "dir"), ["b.txt"]),
    ]
    for (const request of requests) {
      const expected = await on("typescript", ws.root, request)
      const actual = await on("blood", ws.root, request)
      expect(actual.output).toEqual(expected.output)
      expect(actual.truncated).toBe(expected.truncated)
    }
  })

  test("a symbolic link that leaves the root is refused by both", async () => {
    await using ws = await workspace()
    try {
      await symlink(join(ws.outside, "secret.txt"), join(ws.root, "link.txt"))
    } catch {
      return // Windows without the privilege to create links: nothing to test here.
    }
    for (const backend of ["typescript", "blood"] as const) {
      const failure = await on(backend, ws.root, hashRequest(ws.root, ["link.txt"])).catch(
        (e: unknown) => e,
      )
      expect(failure).toBeInstanceOf(ComputeFailure)
      expect((failure as ComputeFailure).code).toBe("invalid_input")
      expect((failure as ComputeFailure).message).not.toContain("do not read")
    }
  })

  test("the program refuses a path that leaves the root when asked directly", async () => {
    await using ws = await workspace()
    // Past the registry, which would have refused this itself.
    const failure = await blood()
      .run(
        {
          id: "direct",
          capability: "content.hash",
          input: { root: ws.root, paths: ["../outside/secret.txt"] },
          limits: { maxOutputBytes: 65_536, maxResults: 1000 },
          deadlineMs: 30_000,
        },
        live(),
      )
      .catch((e: unknown) => e)
    expect((failure as ComputeFailure).code).toBe("invalid_input")
  })
})
