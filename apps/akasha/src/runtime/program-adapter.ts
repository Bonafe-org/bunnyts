/**
 * Runs an implementation that is a program of its own, in any language: one JSON request per line
 * on its standard input, one JSON answer per line on its standard output.
 */
import { AkashaError } from "../errors.ts"
import {
  type AdapterStatus,
  type Artifact,
  type ExecutionRequest,
  type ExecutionResult,
  type MeasureRequest,
  type MeasureResult,
  type Observation,
  PLATFORM,
  type RuntimeAdapter,
  type RuntimeIdentity,
  type RuntimeSession,
  type RuntimeTarget,
} from "./adapter.ts"
import { childEnvironment } from "./environment.ts"

/** Sent as `protocol` with every request. A program must refuse a number it does not know. */
export const PROGRAM_PROTOCOL = 1
const MAX_ANSWER_BYTES = 16 * 1024 * 1024
const START_TIMEOUT_MS = 20_000

type ProgramArtifact = Extract<Artifact, { kind: "program" }>

interface Answer {
  readonly value?: unknown
  readonly error?: { readonly name: string; readonly message: string }
  /** What the program says its own computation took. Optional. */
  readonly computeNs?: number
}

class ProgramLost extends Error {
  readonly reason: "timed-out" | "crashed"
  readonly detail: string
  constructor(reason: "timed-out" | "crashed", detail: string) {
    super(detail)
    this.reason = reason
    this.detail = detail
  }
}

/** One running program and the unread part of what it wrote. */
class Running {
  readonly child: Bun.Subprocess<"pipe", "pipe", "ignore">
  readonly #reader: ReadableStreamDefaultReader<Uint8Array>
  readonly #decoder = new TextDecoder()
  #text = ""

  constructor(command: readonly string[]) {
    try {
      this.child = Bun.spawn([...command], {
        stdin: "pipe",
        stdout: "pipe",
        stderr: "ignore",
        env: childEnvironment(),
      })
    } catch {
      throw new AkashaError("execution_failed", `${command[0]} could not be started`)
    }
    this.#reader = this.child.stdout.getReader()
  }

  async line(): Promise<string> {
    for (;;) {
      const end = this.#text.indexOf("\n")
      if (end !== -1) {
        const line = this.#text.slice(0, end)
        this.#text = this.#text.slice(end + 1)
        return line
      }
      if (this.#text.length > MAX_ANSWER_BYTES) {
        throw new ProgramLost("crashed", `it wrote more than ${MAX_ANSWER_BYTES} bytes in one line`)
      }
      const { done, value } = await this.#reader.read()
      if (done) throw new ProgramLost("crashed", `it ended with code ${await this.child.exited}`)
      this.#text += this.#decoder.decode(value, { stream: true })
    }
  }

  async stop(): Promise<void> {
    this.child.kill()
    await this.child.exited
  }
}

function parseAnswer(line: string, id: number): Answer {
  let answer: unknown
  try {
    answer = JSON.parse(line)
  } catch {
    throw new ProgramLost("crashed", "its answer is not JSON")
  }
  if (typeof answer !== "object" || answer === null || (answer as { id?: unknown }).id !== id) {
    throw new ProgramLost("crashed", "its answer does not carry the request's id")
  }
  const { ok, value, error, computeNs } = answer as Record<string, unknown>
  const time = typeof computeNs === "number" && computeNs >= 0 ? { computeNs } : {}
  if (ok === true) return { value, ...time }
  const { name, message } = (error ?? {}) as Record<string, unknown>
  return { error: { name: String(name ?? "Error"), message: String(message ?? "") }, ...time }
}

class ProgramSession implements RuntimeSession {
  readonly runtime: RuntimeIdentity
  coldStartMs = 0
  readonly #artifact: ProgramArtifact
  #running: Running | undefined
  #inputs: readonly (readonly unknown[])[] = []
  #nextId = 1

  constructor(artifact: ProgramArtifact) {
    this.#artifact = artifact
    this.runtime = { id: `process (${artifact.mode})`, version: artifact.language }
  }

  async #ask(args: readonly unknown[], timeoutMs: number): Promise<Answer> {
    const perCall = this.#artifact.mode === "per-call"
    const program = (this.#running ??= new Running(this.#artifact.command))
    const id = this.#nextId++
    let late = false
    const timer = setTimeout(() => {
      late = true
      program.child.kill()
    }, timeoutMs)
    try {
      program.child.stdin.write(`${JSON.stringify({ protocol: PROGRAM_PROTOCOL, id, args })}\n`)
      if (perCall) await program.child.stdin.end()
      else await program.child.stdin.flush()
      const answer = parseAnswer(await program.line(), id)
      if (perCall) {
        this.#running = undefined
        await program.child.exited
      }
      return answer
    } catch (error) {
      this.#running = undefined
      await program.stop()
      if (late) throw new ProgramLost("timed-out", "it took too long and was stopped")
      if (error instanceof ProgramLost) throw error
      throw new ProgramLost("crashed", "it stopped reading its input")
    } finally {
      clearTimeout(timer)
    }
  }

  /** The time to a first answer, which for a program is the only sign that it is up. */
  async warmUp(args: readonly unknown[]): Promise<void> {
    const started = Bun.nanoseconds()
    await this.#ask(args, START_TIMEOUT_MS)
    this.coldStartMs = (Bun.nanoseconds() - started) / 1e6
  }

  async execute({ args, timeoutMs }: ExecutionRequest): Promise<ExecutionResult> {
    const started = Bun.nanoseconds()
    const finish = (
      status: ExecutionResult["status"],
      observation: Observation,
      metadata: ExecutionResult["metadata"],
    ): ExecutionResult => ({
      status,
      observation,
      durationNs: Bun.nanoseconds() - started,
      runtime: this.runtime,
      platform: PLATFORM,
      artifactHash: this.#artifact.hash,
      metadata,
    })
    try {
      const { value, error, computeNs } = await this.#ask(args, timeoutMs)
      const metadata = computeNs === undefined ? {} : { computeNs }
      return error === undefined
        ? finish("returned", { value }, metadata)
        : finish("threw", { error }, metadata)
    } catch (error) {
      if (!(error instanceof ProgramLost)) throw error
      return finish(error.reason, {}, { detail: error.detail })
    }
  }

  async prepare(inputs: readonly (readonly unknown[])[]): Promise<void> {
    this.#inputs = inputs
    const [first] = inputs
    if (first !== undefined && this.coldStartMs === 0) {
      try {
        await this.warmUp(first)
      } catch (error) {
        throw this.#failed(error)
      }
    }
  }

  async measure({ iterations, timeoutMs }: MeasureRequest): Promise<MeasureResult> {
    const inputs = this.#inputs
    if (inputs.length === 0) throw new AkashaError("invalid_input", "no inputs to measure with")
    let computeNs = 0
    let told = 0
    const started = Bun.nanoseconds()
    try {
      for (let i = 0; i < iterations; i++) {
        const answer = await this.#ask(inputs[i % inputs.length]!, timeoutMs)
        if (answer.computeNs === undefined) continue
        computeNs += answer.computeNs
        told++
      }
    } catch (error) {
      throw this.#failed(error)
    }
    return {
      callNs: (Bun.nanoseconds() - started) / iterations,
      ...(told === iterations && { kernelNs: computeNs / iterations }),
    }
  }

  #failed(error: unknown): unknown {
    return error instanceof ProgramLost
      ? new AkashaError("execution_failed", `the program did not answer: ${error.detail}`)
      : error
  }

  async allocation(): Promise<undefined> {
    return undefined
  }

  async [Symbol.asyncDispose](): Promise<void> {
    const running = this.#running
    this.#running = undefined
    await running?.stop()
  }
}

export class ProgramAdapter implements RuntimeAdapter {
  readonly id = "process"

  async probe(): Promise<AdapterStatus> {
    return { available: true, version: `protocol ${PROGRAM_PROTOCOL}` }
  }

  supports({ backend }: RuntimeTarget): boolean {
    return backend === "process"
  }

  async open(artifact: Artifact): Promise<RuntimeSession> {
    if (artifact.kind !== "program") {
      throw new AkashaError("unsupported", "only a program can run as a process of its own")
    }
    return new ProgramSession(artifact)
  }
}
