/** Backend selection, fallback and the checks the registry makes before and after a run. */
import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { ComputeFailure, ComputeRequest, ComputeResult } from "bunny-warren/compute"
import {
  type BackendOutput,
  type BackendStatus,
  type ComputeBackend,
  ComputeRegistry,
} from "../src/backend.ts"
import { TypeScriptBackend } from "../src/typescript/backend.ts"
import { fakeNative, hashRequest, HELLO_SHA256, workspace } from "./helpers.ts"

const live = (): AbortSignal => new AbortController().signal

async function failureOf(work: Promise<unknown>): Promise<ComputeFailure> {
  const err = await work.then(
    () => null,
    (e: unknown) => e,
  )
  expect(err).toBeInstanceOf(ComputeFailure)
  return err as ComputeFailure
}

/** A backend that answers from a function, counting how often it was asked. */
function scripted(
  name: string,
  run: () => Promise<BackendOutput>,
): ComputeBackend & { calls: number } {
  return {
    name,
    calls: 0,
    async probe(): Promise<BackendStatus> {
      return { available: true, version: "1", capabilities: ["content.hash"] }
    },
    async run(): Promise<BackendOutput> {
      this.calls++
      return run()
    },
  }
}

describe("before a backend runs", () => {
  test("a registry without roots is refused", () => {
    expect(() => new ComputeRegistry({ backends: [new TypeScriptBackend()], roots: [] })).toThrow()
  })

  test("a root outside the authorised ones is refused, existing or not", async () => {
    await using ws = await workspace()
    const registry = new ComputeRegistry({ backends: [new TypeScriptBackend()], roots: [ws.root] })
    await registry.refresh()
    for (const root of [ws.outside, join(ws.root, "..", "outside"), join(ws.root, "absent")]) {
      const failure = await failureOf(
        registry.execute("r", hashRequest(root, ["secret.txt"]), live()),
      )
      expect(failure.code).toBe("invalid_input")
      expect(failure.message).toBe("root is not an authorised directory")
    }
  })

  test("a directory below an authorised root is accepted", async () => {
    await using ws = await workspace()
    const registry = new ComputeRegistry({ backends: [new TypeScriptBackend()], roots: [ws.root] })
    await registry.refresh()
    const result = await registry.execute("r", hashRequest(join(ws.root, "dir"), ["b.txt"]), live())
    expect(result.output["files"]).toHaveLength(1)
  })

  test("paths that try to leave the root never reach a backend", async () => {
    await using ws = await workspace()
    const backend = scripted("spy", async () => ({ output: {}, truncated: false }))
    const registry = new ComputeRegistry({ backends: [backend], roots: [ws.root] })
    await registry.refresh()
    for (const path of [
      "../outside/secret.txt",
      "/etc/passwd",
      "C:/Windows/win.ini",
      "a/../../x",
      "a\\b",
      "a\0b",
    ]) {
      const request = ComputeRequest.parse({
        schemaVersion: 1,
        capability: "content.hash",
        input: { root: ws.root, paths: [path] },
      })
      expect((await failureOf(registry.execute("p", request, live()))).code).toBe("invalid_input")
    }
    expect(backend.calls).toBe(0)
  })

  test("a capability nobody offers is unsupported", async () => {
    await using ws = await workspace()
    const registry = new ComputeRegistry({ backends: [new TypeScriptBackend()], roots: [ws.root] })
    await registry.refresh()
    const request = ComputeRequest.parse({ schemaVersion: 1, capability: "made.up" })
    expect((await failureOf(registry.execute("u", request, live()))).code).toBe("unsupported")
  })
})

describe("discovery", () => {
  test("an unavailable backend is left out and the reason logged", async () => {
    await using ws = await workspace()
    const logs: string[] = []
    const registry = new ComputeRegistry({
      backends: [fakeNative("probe-old"), new TypeScriptBackend()],
      roots: [ws.root],
      onLog: (m) => logs.push(m),
    })
    await registry.refresh()
    expect(registry.backends()).toEqual(["typescript"])
    expect(registry.capabilities()).toEqual([
      "code.search",
      "content.hash",
      "filesystem.scan",
      "repository.diff",
    ])
    expect(logs.some((m) => m.includes("fake unavailable"))).toBe(true)
  })

  test("capabilities outside the contract are ignored", async () => {
    await using ws = await workspace()
    const registry = new ComputeRegistry({
      backends: [fakeNative("probe-extra")],
      roots: [ws.root],
    })
    await registry.refresh()
    expect(registry.capabilities()).toEqual(["content.hash"])
  })
})

describe("fallback", () => {
  for (const mode of ["crash", "garbage", "wrong-shape", "wrong-id"]) {
    test(`a native backend that fails (${mode}) falls back, and the result says so`, async () => {
      await using ws = await workspace()
      const logs: string[] = []
      const registry = new ComputeRegistry({
        backends: [fakeNative(mode), new TypeScriptBackend()],
        roots: [ws.root],
        onLog: (m) => logs.push(m),
      })
      await registry.refresh()
      const result = await registry.execute("f", hashRequest(ws.root, ["a.txt"]), live())
      expect(ComputeResult.safeParse(result).success).toBe(true)
      expect(result.output["files"]).toEqual([{ path: "a.txt", sha256: HELLO_SHA256, bytes: 5 }])
      expect(result.provenance.backend).toBe("typescript")
      expect(result.provenance.fallback).toEqual({ from: "fake", code: "backend_failed" })
      expect(logs.some((m) => m.includes("fake failed content.hash"))).toBe(true)
    })
  }

  test("the last backend's failure is the answer", async () => {
    await using ws = await workspace()
    const registry = new ComputeRegistry({ backends: [fakeNative("crash")], roots: [ws.root] })
    await registry.refresh()
    const failure = await failureOf(registry.execute("f", hashRequest(ws.root, ["a.txt"]), live()))
    expect(failure.code).toBe("backend_failed")
    expect(failure.retryable).toBe(true)
  })

  test("an error that would repeat anywhere is not retried on the next backend", async () => {
    await using ws = await workspace()
    const next = scripted("next", async () => ({ output: {}, truncated: false }))
    const registry = new ComputeRegistry({
      backends: [fakeNative("reports-invalid"), next],
      roots: [ws.root],
    })
    await registry.refresh()
    const failure = await failureOf(registry.execute("f", hashRequest(ws.root, ["a.txt"]), live()))
    expect(failure.code).toBe("invalid_input")
    expect(next.calls).toBe(0)
  })

  test("an unexpected error keeps its text to itself", async () => {
    await using ws = await workspace()
    const registry = new ComputeRegistry({
      backends: [
        scripted("leaky", async () => {
          throw new Error("contents of /etc/shadow")
        }),
      ],
      roots: [ws.root],
    })
    await registry.refresh()
    const failure = await failureOf(registry.execute("f", hashRequest(ws.root, ["a.txt"]), live()))
    expect(failure.code).toBe("backend_failed")
    expect(failure.message).not.toContain("shadow")
  })
})

describe("limits", () => {
  test("a backend that does not answer in time is stopped, with no fallback", async () => {
    await using ws = await workspace()
    await using hanging = fakeNative("hang")
    const next = scripted("next", async () => ({ output: {}, truncated: false }))
    const registry = new ComputeRegistry({ backends: [hanging, next], roots: [ws.root] })
    await registry.refresh()
    const started = performance.now()
    const failure = await failureOf(
      registry.execute("d", hashRequest(ws.root, ["a.txt"], { deadlineMs: 300 }), live()),
    )
    expect(failure.code).toBe("deadline_exceeded")
    expect(failure.retryable).toBe(false)
    expect(performance.now() - started).toBeLessThan(5000)
    expect(hanging.active).toBe(0)
    expect(next.calls).toBe(0)
  })

  test("cancelling stops the process", async () => {
    await using ws = await workspace()
    await using hanging = fakeNative("hang")
    const registry = new ComputeRegistry({ backends: [hanging], roots: [ws.root] })
    await registry.refresh()
    const cancel = new AbortController()
    const work = failureOf(registry.execute("c", hashRequest(ws.root, ["a.txt"]), cancel.signal))
    await Bun.sleep(200)
    expect(hanging.active).toBe(1)
    cancel.abort()
    expect((await work).code).toBe("cancelled")
    expect(hanging.active).toBe(0)
  })

  test("output larger than maxOutputBytes is refused", async () => {
    await using ws = await workspace()
    const registry = new ComputeRegistry({ backends: [new TypeScriptBackend()], roots: [ws.root] })
    await registry.refresh()
    const failure = await failureOf(
      registry.execute(
        "o",
        hashRequest(ws.root, ["a.txt", "empty.txt"], { limits: { maxOutputBytes: 64 } }),
        live(),
      ),
    )
    expect(failure.code).toBe("resource_exhausted")
  })
})
