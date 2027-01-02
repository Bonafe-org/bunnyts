/** One contract for every way of running an implementation. */
import { afterAll, describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { NativeInterface } from "../src/contracts/index.ts"
import type { Artifact, RuntimeSession } from "../src/runtime/adapter.ts"
import { RuntimeRegistry } from "../src/runtime/registry.ts"
import {
  build,
  clangWasmProblem,
  findCompiler,
  type NativeLanguage,
} from "../src/runtime/toolchains.ts"

const NATIVE = join(import.meta.dir, "fixtures", "native")
const cache = await mkdtemp(join(tmpdir(), "akasha-runtime-"))
afterAll(() => rm(cache, { recursive: true, force: true }))

const registry = new RuntimeRegistry()
const SUM: NativeInterface = { symbol: "sum_squares", params: ["f64[]"], returns: "f64" }

const moduleOf = (text: string, functionName = "f"): Artifact => ({
  kind: "module",
  language: "typescript",
  hash: text,
  file: join(NATIVE, "virtual.ts"),
  text,
  functionName,
})
const program = (mode: string, lifetime: "persistent" | "per-call" = "persistent"): Artifact => ({
  kind: "program",
  language: "typescript",
  hash: mode,
  command: [process.execPath, join(NATIVE, "program.ts"), mode],
  mode: lifetime,
})
const open = (artifact: Artifact): Promise<RuntimeSession> => {
  const backend =
    artifact.kind === "module" ? "bun" : artifact.kind === "library" ? artifact.backend : "process"
  return registry.for({ language: artifact.language, backend }).open(artifact)
}

/** Toolchains a machine lacks are skipped, unless CI says they must be there. */
const required = process.env["AKASHA_REQUIRE_TOOLCHAINS"] === "1"
const installed = {
  rust: (await findCompiler("rustc")).available,
  c: (await findCompiler("clang")).available,
  blood: (await findCompiler("blood")).available,
}
const buildsWasm = (await clangWasmProblem()) === undefined
const native: [string, NativeLanguage, "ffi" | "wasm", string][] = [
  ["Rust library", "rust", "ffi", "sum.rs"],
  ["C library", "c", "ffi", "sum.c"],
  ["C as WebAssembly", "c", "wasm", "sum.c"],
  ["Blood library", "blood", "ffi", "sum.blood"],
  ["Blood as WebAssembly", "blood", "wasm", "sum.blood"],
]

async function keepsTheContract(artifact: Artifact): Promise<void> {
  await using session = await open(artifact)
  const call = async (values: number[]) => {
    const result = await session.execute({ args: [values], timeoutMs: 10_000 })
    expect(result).toMatchObject({ status: "returned", artifactHash: artifact.hash })
    expect(result.durationNs).toBeGreaterThan(0)
    return result.observation.value
  }
  expect(await call([1, 2, 3])).toBe(14)
  expect(await call([])).toBe(0)
  expect(await call([0.5, -1.5])).toBe(2.5)
  expect(await call(Array.from({ length: 20_000 }, () => 1))).toBe(20_000)

  await session.prepare([[[1, 2]], [[3]]], false)
  const measured = await session.measure({ iterations: 20, timeoutMs: 20_000 })
  expect(measured.callNs).toBeGreaterThan(0)
  expect(session.coldStartMs).toBeGreaterThan(0)
}

describe("contract", () => {
  test("TypeScript", () =>
    keepsTheContract(
      moduleOf("const f = (xs: number[]): number => xs.reduce((total, x) => total + x * x, 0)"),
    ))
  test("program, kept running", () => keepsTheContract(program("sum")))
  test(
    "program, started for every call",
    () => keepsTheContract(program("sum", "per-call")),
    30_000,
  )

  for (const [name, language, backend, file] of native) {
    const compiler = language === "cpp" ? installed.c : installed[language]
    const available = compiler && (backend !== "wasm" || language !== "c" || buildsWasm)
    test.skipIf(!available && !required)(
      name,
      async () => {
        const source = await Bun.file(join(NATIVE, file)).text()
        const artifact = await build({ language, backend, source, interface: SUM }, cache)
        await keepsTheContract(artifact)
        // The same source is not built twice.
        expect(await build({ language, backend, source, interface: SUM }, cache)).toEqual(artifact)
      },
      120_000,
    )
  }
})

describe("modules", () => {
  test("a candidate's text replaces the file, and its imports still resolve from there", async () => {
    const text = 'import { RATE } from "../src/rates.ts"\nfunction f(n: number) { return n * RATE }'
    await using session = await open(moduleOf(text))
    const result = await session.execute({ args: [10], timeoutMs: 5000 })
    expect(result.observation.value).toBe(12)
  })

  test("values keep what JSON would lose", async () => {
    await using session = await open(moduleOf("function f(x: unknown) { return x }"))
    // oxlint-disable-next-line no-sparse-arrays
    const given = [NaN, -0, Infinity, undefined, , new Map([["a", 1]])]
    const { observation } = await session.execute({ args: [given], timeoutMs: 5000 })
    expect(observation.value).toStrictEqual(given)
    expect(observation.aliases).toEqual(["result is argument 1"])
  })

  test("errors, changed arguments and classes are reported", async () => {
    const text = `class Box { n = 1 }
      function f(kind: string, list: number[]) {
        list.push(9)
        if (kind === "throw") throw new RangeError("too big")
        return new Box()
      }`
    await using session = await open(moduleOf(text))
    const threw = await session.execute({ args: ["throw", [1]], timeoutMs: 5000 })
    expect(threw.status).toBe("threw")
    expect(threw.observation.error).toEqual({ name: "RangeError", message: "too big" })
    expect(threw.observation.argsAfter).toEqual(["throw", [1, 9]])
    const returned = await session.execute({ args: ["", []], timeoutMs: 5000 })
    expect(returned.observation.classes).toEqual(["result: Box"])
  })

  test("a result that cannot be copied out is unreadable, not a crash", async () => {
    await using session = await open(moduleOf("function f() { return () => 1 }"))
    expect((await session.execute({ args: [], timeoutMs: 5000 })).status).toBe("unreadable")
  })

  test("an endless call and a crash end the process, and the next call works", async () => {
    const text = `function f(kind: string) {
      if (kind === "hang") for (;;) {}
      if (kind === "exit") process.exit(7)
      return kind
    }`
    await using session = await open(moduleOf(text))
    expect((await session.execute({ args: ["hang"], timeoutMs: 300 })).status).toBe("timed-out")
    const crashed = await session.execute({ args: ["exit"], timeoutMs: 5000 })
    expect(crashed).toMatchObject({ status: "crashed", metadata: { exitCode: 7 } })
    const after = await session.execute({ args: ["fine"], timeoutMs: 5000 })
    expect(after.observation.value).toBe("fine")
  })

  test("the code gets none of this process's variables", async () => {
    process.env["AKASHA_TEST_SECRET"] = "hunter2"
    try {
      await using session = await open(
        moduleOf("function f() { return JSON.stringify(process.env) }"),
      )
      const { observation } = await session.execute({ args: [], timeoutMs: 5000 })
      expect(observation.value).toBeString()
      expect(observation.value).not.toContain("hunter2")
    } finally {
      delete process.env["AKASHA_TEST_SECRET"]
    }
  })

  test("a file that does not load says why", async () => {
    await expect(
      open(moduleOf('throw new Error("broken at import")\nfunction f() {}')),
    ).rejects.toThrow("broken at import")
  })

  test("more allocation is seen as more", async () => {
    const inputs = [[Array.from({ length: 1000 }, (_, i) => i + 0.5)]]
    const bytes = async (text: string): Promise<number> => {
      await using session = await open(moduleOf(text))
      await session.prepare(inputs, false)
      await session.measure({ iterations: 2000, timeoutMs: 20_000 })
      return (await session.allocation())!
    }
    const none = await bytes(
      "const f = (xs: number[]) => { let s = 0; for (const x of xs) s += x; return s }",
    )
    const one = await bytes("const f = (xs: number[]) => xs.map((x) => x * 2)")
    expect(one).toBeGreaterThan(none + 4000)
  })
})

describe("programs", () => {
  const ask = async (mode: string, timeoutMs = 10_000) => {
    await using session = await open(program(mode))
    return await session.execute({ args: [[1]], timeoutMs })
  }
  test("an error is a result", async () => {
    expect(await ask("fail")).toMatchObject({
      status: "threw",
      observation: { error: { name: "RangeError", message: "no" } },
    })
  })
  test("no answer, an early end and a broken protocol", async () => {
    expect((await ask("hang", 1500)).status).toBe("timed-out")
    for (const mode of ["exit", "garbage", "wrong-id"]) {
      expect((await ask(mode)).status).toBe("crashed")
    }
  })
  test("a program that is not there is refused", async () => {
    const artifact: Artifact = {
      kind: "program",
      language: "rust",
      hash: "",
      command: [join(NATIVE, "missing")],
      mode: "persistent",
    }
    await using session = await open(artifact)
    await expect(session.execute({ args: [], timeoutMs: 1000 })).rejects.toThrow(
      "could not be started",
    )
  })
  test("it gets none of this process's variables", async () => {
    process.env["AKASHA_TEST_SECRET"] = "hunter2"
    try {
      expect((await ask("env")).observation.value).not.toContain("AKASHA_TEST_SECRET")
    } finally {
      delete process.env["AKASHA_TEST_SECRET"]
    }
  })
})

const programs: [string, NativeLanguage, string][] = [
  ["Rust program", "rust", "program.rs"],
  ["Blood program", "blood", "program.blood"],
]
describe("native programs", () => {
  for (const [name, language, file] of programs) {
    const available = language === "blood" ? installed.blood : installed.rust
    test.skipIf(!available && !required)(
      name,
      async () => {
        const source = await Bun.file(join(NATIVE, file)).text()
        const artifact = await build({ language, backend: "process", source }, cache)
        await keepsTheContract(artifact)
        await using session = await open(artifact)
        await session.prepare([[[1, 2]]], false)
        const { callNs, kernelNs } = await session.measure({ iterations: 20, timeoutMs: 20_000 })
        expect(kernelNs!).toBeLessThan(callNs)
      },
      120_000,
    )
  }
})

describe("builds", () => {
  test("what is not supported says so", async () => {
    const request = { language: "rust", backend: "wasm", source: "", interface: SUM } as const
    await expect(build(request, cache)).rejects.toThrow("not built here")
  })
  test("a function name cannot carry a compiler option", async () => {
    const source = await Bun.file(join(NATIVE, "sum.blood")).text()
    const bad = { ...SUM, symbol: "x,-Wl,--evil" }
    await expect(
      build({ language: "blood", backend: "wasm", source, interface: bad }, cache),
    ).rejects.toThrow("needs the name")
  })
  test.skipIf(!installed.c)("a source that does not compile leaves nothing behind", async () => {
    const source = "this is not C"
    const request = { language: "c", backend: "ffi", source, interface: SUM } as const
    await expect(build(request, cache)).rejects.toThrow("clang failed")
    const left = [...new Bun.Glob("*.tmp").scanSync({ cwd: cache, onlyFiles: false })]
    expect(left).toEqual([])
  })
})
