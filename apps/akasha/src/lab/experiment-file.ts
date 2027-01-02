/** Experiment files: inputs and candidates written by hand, for what types and rules cannot give. */
import { dirname, join } from "node:path"
import { z } from "zod"
import { resolveInside } from "../analysis/paths.ts"
import { AkashaError } from "../errors.ts"
import { sha256 } from "../hash.ts"
import type { Artifact } from "../runtime/adapter.ts"
import { HostLost, HostProcess } from "../runtime/host-process.ts"
import { build } from "../runtime/toolchains.ts"

const Interface = z.strictObject({
  symbol: z.string().regex(/^[A-Za-z_]\w{0,63}$/),
  params: z
    .array(z.enum(["f64[]", "i32[]", "f64", "i32"]))
    .max(8)
    .readonly(),
  returns: z.enum(["f64", "i32"]),
})
const Built = z.strictObject({
  label: z.string().min(1).max(80),
  language: z.enum(["rust", "c", "cpp", "blood"]),
  backend: z.enum(["ffi", "wasm", "process"]),
  /** Path of the source file, relative to the experiment file. */
  source: z.string().min(1),
  interface: Interface.optional(),
  mode: z.enum(["persistent", "per-call"]).optional(),
})
const Ready = z.strictObject({
  label: z.string().min(1).max(80),
  language: z.enum(["typescript", "javascript", "rust", "c", "cpp", "blood"]),
  backend: z.literal("process"),
  /** A program that already exists, and its fixed arguments. */
  command: z.array(z.string()).min(1),
  mode: z.enum(["persistent", "per-call"]).optional(),
})
const Definition = z.strictObject({
  target: z.string().regex(/^[^#]+#[^#]+$/, "must look like ./file.ts#functionName"),
  constraints: z.array(z.string().max(200)).max(20).default([]),
  candidates: z
    .array(z.union([Built, Ready]))
    .max(20)
    .default([]),
})

/** What the default export of an experiment file may hold. */
export type ExperimentInput = z.input<typeof Definition> & {
  /** Makes the arguments of one call. Called with a seeded generator, so runs can be repeated. */
  readonly inputs?: (random: () => number, size: number) => unknown[]
}

/** Gives an experiment file its types. */
export const defineExperiment = (definition: ExperimentInput): ExperimentInput => definition

export type ForeignCandidate = z.output<typeof Built> | z.output<typeof Ready>

const TIMEOUT_MS = 30_000

/** The file's code runs in a child process with an empty environment, never in Akasha's own. */
export class ExperimentFile implements AsyncDisposable {
  readonly targetFile: string
  readonly functionName: string
  readonly constraints: readonly string[]
  readonly candidates: readonly ForeignCandidate[]
  readonly makesInputs: boolean
  readonly #path: string
  readonly #host: HostProcess

  private constructor(
    path: string,
    host: HostProcess,
    definition: z.output<typeof Definition>,
    targetFile: string,
    makesInputs: boolean,
  ) {
    this.#path = path
    this.#host = host
    this.targetFile = targetFile
    this.functionName = definition.target.split("#")[1]!
    this.constraints = definition.constraints
    this.candidates = definition.candidates
    this.makesInputs = makesInputs
  }

  static async open(root: string, path: string): Promise<ExperimentFile> {
    const file = await resolveInside(root, path)
    const host = await HostProcess.start()
    try {
      const loaded = await host.request({ type: "load-experiment", file }, TIMEOUT_MS)
      const raw = loaded.definition as Record<string, unknown>
      const parsed = Definition.safeParse(raw)
      if (!parsed.success) {
        const [issue] = parsed.error.issues
        throw new AkashaError(
          "invalid_input",
          `${path}: ${issue?.path.join(".")} ${issue?.message}`,
        )
      }
      const target = join(dirname(file), parsed.data.target.split("#")[0]!)
      const targetFile = await resolveInside(root, target)
      return new ExperimentFile(file, host, parsed.data, targetFile, loaded.makesInputs)
    } catch (error) {
      await host[Symbol.asyncDispose]()
      if (error instanceof HostLost) {
        throw new AkashaError("execution_failed", `${path} ${error.message}`)
      }
      throw error
    }
  }

  async generate(seed: number, size: number, count: number): Promise<unknown[][]> {
    const request = { type: "generate", seed, size, count } as const
    return (await this.#host.request(request, TIMEOUT_MS)) as unknown[][]
  }

  /** The source that is shown and hashed, and the thing that runs. */
  async realize(
    root: string,
    candidate: ForeignCandidate,
    cache: string,
  ): Promise<{ readonly code: string; readonly artifact: Artifact }> {
    if ("command" in candidate) {
      const { language, command, mode = "persistent" } = candidate
      const code = command.join(" ")
      return { code, artifact: { kind: "program", language, hash: sha256(code), command, mode } }
    }
    const { language, backend, interface: abi, mode } = candidate
    const source = await resolveInside(root, join(dirname(this.#path), candidate.source))
    const code = await Bun.file(source).text()
    const artifact = await build(
      {
        language,
        backend,
        source: code,
        ...(abi !== undefined && { interface: abi }),
        ...(mode !== undefined && { mode }),
      },
      cache,
    )
    return { code, artifact }
  }

  async hash(): Promise<string> {
    const parts = [await Bun.file(this.#path).text()]
    for (const candidate of this.candidates) {
      if ("source" in candidate) {
        parts.push(await Bun.file(join(dirname(this.#path), candidate.source)).text())
      }
    }
    return sha256(JSON.stringify(parts))
  }

  async [Symbol.asyncDispose](): Promise<void> {
    await this.#host[Symbol.asyncDispose]()
  }
}
