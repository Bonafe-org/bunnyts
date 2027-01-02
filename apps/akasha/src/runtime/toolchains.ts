/** Finds the compilers that are installed and builds single-file implementations with them. */
import { existsSync, realpathSync } from "node:fs"
import { mkdir, rename, rm } from "node:fs/promises"
import { homedir } from "node:os"
import { basename, delimiter, dirname, join } from "node:path"
import type { NativeInterface } from "../contracts/index.ts"
import { AkashaError } from "../errors.ts"
import { contentId, sha256 } from "../hash.ts"
import type { Artifact } from "./adapter.ts"

export type Compiler = "rustc" | "clang" | "blood"
export type NativeLanguage = "rust" | "c" | "cpp" | "blood"
export type NativeBackend = "ffi" | "wasm" | "process"

const COMPILER_OF: Readonly<Record<NativeLanguage, Compiler>> = {
  rust: "rustc",
  c: "clang",
  cpp: "clang",
  blood: "blood",
}

/** Where installers put a compiler without adding it to PATH. */
const KNOWN_DIRECTORIES: readonly string[] = [
  join(homedir(), ".blood", "bin"),
  join(homedir(), ".cargo", "bin"),
  ...(process.platform === "win32" ? ["C:\\Program Files\\LLVM\\bin"] : []),
]
const BUILD_TIMEOUT_MS = 180_000
const isWindows = process.platform === "win32"

export type ToolchainStatus =
  | { readonly available: true; readonly version: string; readonly path: string }
  | { readonly available: false; readonly reason: string }

function searchPath(): string {
  return [process.env["PATH"] ?? "", ...KNOWN_DIRECTORIES.filter(existsSync)].join(delimiter)
}

async function run(
  command: readonly string[],
  cwd: string,
  timeoutMs: number,
): Promise<{ readonly code: number; readonly output: string }> {
  // Compilers need their own settings (linker, SDK), so unlike the code they build they keep
  // the environment. Only the search path is extended.
  const child = Bun.spawn([...command], {
    cwd,
    env: { ...process.env, PATH: searchPath(), Path: undefined },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    timeout: timeoutMs,
  })
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ])
  return { code, output: `${out}${err}`.trim() }
}

const probes = new Map<Compiler, Promise<ToolchainStatus>>()

export function findCompiler(compiler: Compiler): Promise<ToolchainStatus> {
  const known = probes.get(compiler)
  if (known !== undefined) return known
  const probe = (async (): Promise<ToolchainStatus> => {
    const path = Bun.which(compiler, { PATH: searchPath() })
    if (path === null) return { available: false, reason: "not installed" }
    const { code, output } = await run([path, "--version"], process.cwd(), 10_000)
    return code === 0
      ? { available: true, version: output.split("\n")[0]!.trim(), path }
      : { available: false, reason: `${compiler} --version failed` }
  })()
  probes.set(compiler, probe)
  return probe
}

let wasmProblem: Promise<string | undefined> | undefined

/** Why Clang cannot build WebAssembly here, if it cannot. Apple's has no such target, for one. */
export function clangWasmProblem(): Promise<string | undefined> {
  wasmProblem ??= (async () => {
    const clang = await findCompiler("clang")
    if (!clang.available) return `clang is ${clang.reason}`
    const { output } = await run([clang.path, "--print-targets"], process.cwd(), 10_000)
    if (!/\bwasm32\b/.test(output)) return "this clang has no WebAssembly target"
    const near = [dirname(realpathSync(clang.path)), searchPath()].join(delimiter)
    return Bun.which("wasm-ld", { PATH: near }) === null ? "wasm-ld is not installed" : undefined
  })()
  return wasmProblem
}

export interface BuildRequest {
  readonly language: NativeLanguage
  readonly backend: NativeBackend
  readonly source: string
  readonly interface?: NativeInterface
  /** For a program: keep it running, or start it for every call. */
  readonly mode?: "persistent" | "per-call"
}

async function unsupported({ language, backend }: BuildRequest): Promise<string | undefined> {
  if (backend !== "wasm" || language === "blood") return undefined
  // Rust needs a target that has to be installed first, which is not done for anyone.
  return language === "rust"
    ? "Rust to WebAssembly is not built here; use the ffi or process backend"
    : clangWasmProblem()
}

function outputName(backend: NativeBackend): string {
  if (backend === "wasm") return "implementation.wasm"
  if (backend === "process") return isWindows ? "implementation.exe" : "implementation"
  const extension = isWindows ? "dll" : process.platform === "darwin" ? "dylib" : "so"
  return `implementation.${extension}`
}

/** The compiler's arguments, after writing the source files it reads into `directory`. */
async function layOut(
  { language, backend, source, interface: abi }: BuildRequest,
  directory: string,
  output: string,
): Promise<readonly string[]> {
  if (language === "rust") {
    await Bun.write(join(directory, "implementation.rs"), source)
    const type = backend === "ffi" ? "cdylib" : "bin"
    return [
      "-C",
      "opt-level=3",
      "--edition",
      "2024",
      "--crate-type",
      type,
      "-o",
      output,
      "implementation.rs",
    ]
  }
  if (language === "blood") {
    const name = /^\s*namespace\s+([a-z][a-z0-9_]*)\s*$/m.exec(source)?.[1]
    if (name === undefined) {
      throw new AkashaError("invalid_input", "a Blood source needs a `namespace` of its own")
    }
    const isProgram = backend === "process"
    const fields = isProgram
      ? [`entry: "${name}.main"`, "caps: [.Stdio, .Clock]"]
      : [`ffi: Ffi { symbols: ["${abi?.symbol}"] }`]
    await Bun.write(join(directory, isProgram ? "main.blood" : "lib.blood"), source)
    await Bun.write(
      join(directory, "package.blood"),
      `Package {\n    name: "${name}"\n    version: "0.0.0"\n    ${fields.join("\n    ")}\n}\n`,
    )
    const target = backend === "wasm" ? ["--target", "wasm32-unknown-unknown"] : []
    const emit = isProgram ? [] : ["--emit", "cdylib"]
    return ["build", ...(isProgram ? [] : [name]), "--release", ...target, ...emit, "-o", output]
  }
  const file = language === "c" ? "implementation.c" : "implementation.cpp"
  await Bun.write(join(directory, file), source)
  if (backend === "wasm") {
    const exports = [abi?.symbol ?? "", "__heap_base"].map((name) => `-Wl,--export=${name}`)
    return ["--target=wasm32", "-O3", "-nostdlib", "-Wl,--no-entry", ...exports, "-o", output, file]
  }
  const shared = backend === "ffi" ? ["-shared", ...(isWindows ? [] : ["-fPIC"])] : []
  return ["-O3", ...shared, "-o", output, file]
}

/**
 * Builds into `cache`, in a folder named after the source, the compiler's version and the options.
 * The same request finds the earlier build; a build that fails leaves nothing behind.
 */
export async function build(request: BuildRequest, cache: string): Promise<Artifact> {
  const { language, backend, source, interface: abi } = request
  const reason = await unsupported(request)
  if (reason !== undefined) throw new AkashaError("unsupported", reason)
  if (backend !== "process" && !/^[A-Za-z_]\w{0,63}$/.test(abi?.symbol ?? "")) {
    throw new AkashaError("invalid_input", "a library needs the name of the function it exports")
  }
  const compiler = COMPILER_OF[language]
  const found = await findCompiler(compiler)
  if (!found.available) {
    throw new AkashaError(
      "unsupported",
      `${compiler} is ${found.reason}, so ${language} cannot be built`,
    )
  }
  const id = contentId(
    "art",
    source,
    language,
    backend,
    found.version,
    process.platform,
    process.arch,
    abi?.symbol ?? null,
  )
  const directory = join(cache, id)
  const output = outputName(backend)
  const path = join(directory, output)
  if (!existsSync(path)) {
    const temporary = join(cache, `${id}.${process.pid}.tmp`, id)
    await mkdir(temporary, { recursive: true })
    try {
      const args = await layOut(request, temporary, output)
      const { code, output: log } = await run([found.path, ...args], temporary, BUILD_TIMEOUT_MS)
      if (code !== 0 || !existsSync(join(temporary, output))) {
        throw new AkashaError("execution_failed", `${compiler} failed:\n${log.slice(0, 4000)}`)
      }
      try {
        await rename(temporary, directory)
      } catch (error) {
        // Another process finished the same build first; its result is the same.
        if (!existsSync(path)) throw error
      }
    } finally {
      await rm(dirname(temporary), { recursive: true, force: true })
    }
  }
  const hash = sha256(new Uint8Array(await Bun.file(path).arrayBuffer()))
  if (backend === "process") {
    return { kind: "program", language, hash, command: [path], mode: request.mode ?? "persistent" }
  }
  return { kind: "library", language, hash, backend, path, interface: abi! }
}

export const artifactName = (artifact: Artifact): string =>
  artifact.kind === "module"
    ? artifact.functionName
    : basename(artifact.kind === "library" ? artifact.path : (artifact.command[0] ?? ""))
