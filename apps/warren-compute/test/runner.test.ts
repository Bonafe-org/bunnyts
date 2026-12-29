/** The native runner against a program that misbehaves in each way it could. */
import { afterEach, describe, expect, test } from "bun:test"
import { ComputeFailure } from "bunny-warren/compute"
import type { BackendRequest } from "../src/backend.ts"
import { NativeBackend, WINDOWS_REQUIRED_ENV } from "../src/native/runner.ts"
import { fakeNative, workspace } from "./helpers.ts"

const request = (root: string, maxOutputBytes = 65_536): BackendRequest => ({
  id: "req-1",
  capability: "content.hash",
  input: { root, paths: ["a.txt"] },
  limits: { maxOutputBytes, maxResults: 1000 },
  deadlineMs: 30_000,
})

const live = (): AbortSignal => new AbortController().signal

async function failureOf(work: Promise<unknown>): Promise<ComputeFailure> {
  const err = await work.then(
    () => null,
    (e: unknown) => e,
  )
  expect(err).toBeInstanceOf(ComputeFailure)
  return err as ComputeFailure
}

describe("probe", () => {
  test("describes a program that follows the protocol", async () => {
    expect(await fakeNative("ok").probe()).toEqual({
      available: true,
      version: "fake-1",
      capabilities: ["content.hash"],
    })
  })

  test("a missing program is unavailable, not an exception", async () => {
    const backend = new NativeBackend({ name: "absent", command: ["warren-no-such-program-xyz"] })
    expect((await backend.probe()).available).toBe(false)
  })

  for (const mode of ["probe-garbage", "probe-old"]) {
    test(`a program that answers wrongly (${mode}) is unavailable`, async () => {
      expect((await fakeNative(mode).probe()).available).toBe(false)
    })
  }

  test("an empty command is refused when the backend is built", () => {
    expect(() => new NativeBackend({ name: "x", command: [] })).toThrow()
  })
})

describe("what the program is given", () => {
  const before = process.env["WARREN_WORKER_TOKEN"]
  afterEach(() => {
    if (before === undefined) delete process.env["WARREN_WORKER_TOKEN"]
    else process.env["WARREN_WORKER_TOKEN"] = before
  })

  test("none of this process's environment, and the root as working directory", async () => {
    await using ws = await workspace()
    process.env["WARREN_WORKER_TOKEN"] = "must-not-reach-the-child"
    const { output } = await fakeNative("env").run(request(ws.root), live())
    const keys = (output["keys"] as string[]).map((k) => k.toUpperCase())
    expect(keys).not.toContain("WARREN_WORKER_TOKEN")
    if (process.platform === "win32") {
      // Windows adds what it needs to start a program; nothing beyond that list.
      expect(keys.filter((k) => !WINDOWS_REQUIRED_ENV.includes(k))).toEqual([])
      expect(output["path"]).not.toBe(process.env["PATH"])
      expect((output["path"] as string).toLowerCase()).toEndWith("\\system32")
    } else {
      expect(keys).toEqual([])
    }
    expect((output["cwd"] as string).toLowerCase()).toBe(ws.root.toLowerCase())
  })
})

describe("answers the runner does not believe", () => {
  for (const mode of ["garbage", "two-lines", "wrong-id", "extra-field", "crash"]) {
    test(`${mode} is a backend failure`, async () => {
      await using ws = await workspace()
      const failure = await failureOf(fakeNative(mode).run(request(ws.root), live()))
      expect(failure.code).toBe("backend_failed")
    })
  }

  test("a program cannot claim the request was cancelled", async () => {
    await using ws = await workspace()
    const failure = await failureOf(fakeNative("claims-cancelled").run(request(ws.root), live()))
    expect(failure.code).toBe("backend_failed")
  })

  test("a program's own invalid_input is passed on", async () => {
    await using ws = await workspace()
    const failure = await failureOf(fakeNative("reports-invalid").run(request(ws.root), live()))
    expect(failure.code).toBe("invalid_input")
  })

  test("more output than allowed kills the program", async () => {
    await using ws = await workspace()
    await using backend = fakeNative("huge")
    const failure = await failureOf(backend.run(request(ws.root, 1024), live()))
    expect(failure.code).toBe("resource_exhausted")
    expect(backend.active).toBe(0)
  })
})

describe("lifecycle", () => {
  test("aborting kills the program and rejects with the signal's reason", async () => {
    await using ws = await workspace()
    await using backend = fakeNative("hang")
    const stop = new AbortController()
    const work = backend.run(request(ws.root), stop.signal).catch((e: unknown) => e)
    await Bun.sleep(200)
    expect(backend.active).toBe(1)
    const reason = new ComputeFailure("deadline_exceeded", "too slow")
    stop.abort(reason)
    expect(await work).toBe(reason)
    expect(backend.active).toBe(0)
  })

  test("no more processes than maxConcurrent, and a waiting request can be cancelled", async () => {
    await using ws = await workspace()
    await using backend = fakeNative("hang", 1)
    const first = new AbortController()
    const second = new AbortController()
    const a = backend.run(request(ws.root), first.signal).catch((e: unknown) => e)
    const b = backend.run(request(ws.root), second.signal).catch((e: unknown) => e)
    await Bun.sleep(200)
    expect(backend.active).toBe(1)
    second.abort(new ComputeFailure("cancelled", "cancelled"))
    expect(((await b) as ComputeFailure).code).toBe("cancelled")
    expect(backend.active).toBe(1)
    first.abort(new ComputeFailure("cancelled", "cancelled"))
    await a
    expect(backend.active).toBe(0)
  })

  test("disposing kills what is running and refuses more", async () => {
    await using ws = await workspace()
    const backend = fakeNative("hang")
    const work = backend.run(request(ws.root), live()).catch((e: unknown) => e)
    await Bun.sleep(200)
    await backend[Symbol.asyncDispose]()
    expect(backend.active).toBe(0)
    expect(((await work) as ComputeFailure).code).toBe("backend_failed")
    const failure = await failureOf(backend.run(request(ws.root), live()))
    expect(failure.code).toBe("backend_failed")
  })
})
