/**
 * Runs a native compute program as a separate process per request, and believes nothing
 * it says without checking. The program gets no environment, a bounded time and a
 * bounded amount of output; see apps/warren/docs/compute.md for what that does not cover.
 */
import { ComputeFailure, type ComputeErrorCode } from "bunny-warren/compute"
import type { BackendOutput, BackendRequest, BackendStatus, ComputeBackend } from "../backend.ts"
import {
  NATIVE_PROTOCOL,
  NativeDescription,
  type NativeRequest,
  NativeResponse,
} from "./protocol.ts"

export interface NativeBackendOptions {
  readonly name: string
  /** Program and fixed leading arguments. Never built from request data. */
  readonly command: readonly string[]
  /** Processes alive at once. Further requests wait. Default 2. */
  readonly maxConcurrent?: number
  /** Limit for the `--capabilities` probe. Default 5000. */
  readonly probeTimeoutMs?: number
}

/** Room for the response's own fields around `output`. */
const ENVELOPE_BYTES = 4096
const MAX_DESCRIPTION_BYTES = 16 * 1024

/** Codes a program may report about itself. The rest are the runner's to decide. */
const REPORTABLE: ReadonlySet<ComputeErrorCode> = new Set([
  "invalid_input",
  "unsupported",
  "resource_exhausted",
  "backend_failed",
])

/**
 * Variables Windows needs to start a program at all. Bun copies any of them that are
 * missing from this process, so they cannot be withheld; none holds a credential.
 */
export const WINDOWS_REQUIRED_ENV: readonly string[] = [
  "HOMEDRIVE",
  "HOMEPATH",
  "LOGONSERVER",
  "PATH",
  "SYSTEMDRIVE",
  "SYSTEMROOT",
  "TEMP",
  "USERDOMAIN",
  "USERNAME",
  "USERPROFILE",
  "WINDIR",
]

/**
 * Nothing from this process's environment, so no token or key can reach the program.
 * On Windows the variables above arrive regardless; `PATH` is narrowed to the system
 * directory so the program cannot be pointed at something planted elsewhere.
 */
function childEnvironment(): Record<string, string> {
  if (process.platform !== "win32") return {}
  const systemRoot = process.env["SystemRoot"] ?? "C:\\Windows"
  return { SystemRoot: systemRoot, PATH: `${systemRoot}\\System32` }
}

interface Collected {
  readonly stdout: string
  readonly exitCode: number
}

export class NativeBackend implements ComputeBackend, AsyncDisposable {
  readonly name: string
  readonly #o: NativeBackendOptions
  readonly #live = new Set<Bun.Subprocess>()
  readonly #waiting: (() => void)[] = []
  #free: number
  #disposed = false

  constructor(options: NativeBackendOptions) {
    if (options.command.length === 0) throw new Error("command must name a program")
    this.name = options.name
    this.#o = options
    this.#free = options.maxConcurrent ?? 2
  }

  /** Processes running now. */
  get active(): number {
    return this.#live.size
  }

  async probe(): Promise<BackendStatus> {
    try {
      const { stdout, exitCode } = await this.#collect(
        ["--capabilities"],
        null,
        undefined,
        AbortSignal.timeout(this.#o.probeTimeoutMs ?? 5000),
        MAX_DESCRIPTION_BYTES,
      )
      if (exitCode !== 0) return { available: false, reason: `probe exited with code ${exitCode}` }
      const described = NativeDescription.safeParse(parseLine(stdout))
      if (!described.success) {
        return { available: false, reason: "probe output does not match the protocol" }
      }
      return {
        available: true,
        version: described.data.version,
        capabilities: described.data.capabilities,
      }
    } catch (err) {
      const reason = err instanceof ComputeFailure ? err.message : "probe failed"
      return { available: false, reason }
    }
  }

  async run(request: BackendRequest, signal: AbortSignal): Promise<BackendOutput> {
    await this.#acquire(signal)
    try {
      const message: NativeRequest = {
        protocol: NATIVE_PROTOCOL,
        id: request.id,
        capability: request.capability,
        input: request.input,
        limits: request.limits,
        deadlineMs: request.deadlineMs,
      }
      const root = request.input["root"]
      const { stdout, exitCode } = await this.#collect(
        [],
        `${JSON.stringify(message)}\n`,
        typeof root === "string" ? root : undefined,
        signal,
        request.limits.maxOutputBytes + ENVELOPE_BYTES,
      )
      if (exitCode !== 0) {
        throw new ComputeFailure("backend_failed", `${this.name} exited with code ${exitCode}`)
      }
      const response = NativeResponse.safeParse(parseLine(stdout))
      if (!response.success || response.data.id !== request.id) {
        throw new ComputeFailure("backend_failed", `${this.name} broke the protocol`)
      }
      if (!response.data.ok) {
        const code = REPORTABLE.has(response.data.code) ? response.data.code : "backend_failed"
        throw new ComputeFailure(code, `${this.name}: ${response.data.message.slice(0, 500)}`)
      }
      return { output: response.data.output, truncated: response.data.truncated }
    } finally {
      this.#release()
    }
  }

  /** Kills whatever is still running and refuses further work. */
  async [Symbol.asyncDispose](): Promise<void> {
    this.#disposed = true
    const live = [...this.#live]
    for (const child of live) child.kill()
    await Promise.all(live.map((child) => child.exited))
    for (const wake of this.#waiting.splice(0)) wake()
  }

  async #acquire(signal: AbortSignal): Promise<void> {
    while (this.#free === 0) {
      signal.throwIfAborted()
      let wake!: () => void
      const turn = new Promise<void>((resolve) => (wake = resolve))
      this.#waiting.push(wake)
      signal.addEventListener("abort", wake, { once: true })
      await turn
      signal.removeEventListener("abort", wake)
      const at = this.#waiting.indexOf(wake)
      if (at !== -1) this.#waiting.splice(at, 1)
    }
    signal.throwIfAborted()
    if (this.#disposed) throw new ComputeFailure("backend_failed", `${this.name} is shut down`)
    this.#free--
  }

  #release(): void {
    this.#free++
    this.#waiting.shift()?.()
  }

  /**
   * One process from start to exit. It is killed when `signal` aborts or when it writes
   * more than `maxBytes`; either way this resolves only after the process is gone.
   */
  async #collect(
    args: readonly string[],
    stdin: string | null,
    cwd: string | undefined,
    signal: AbortSignal,
    maxBytes: number,
  ): Promise<Collected> {
    signal.throwIfAborted()
    if (this.#disposed) throw new ComputeFailure("backend_failed", `${this.name} is shut down`)
    let child: Bun.Subprocess<"pipe", "pipe", "ignore">
    try {
      child = Bun.spawn([...this.#o.command, ...args], {
        stdin: "pipe",
        stdout: "pipe",
        stderr: "ignore",
        env: childEnvironment(),
        ...(cwd === undefined ? {} : { cwd }),
      })
    } catch {
      throw new ComputeFailure("backend_failed", `${this.name} could not be started`)
    }
    this.#live.add(child)
    const kill = (): void => child.kill()
    signal.addEventListener("abort", kill, { once: true })
    try {
      if (stdin !== null) child.stdin.write(stdin)
      await child.stdin.end()

      const chunks: Uint8Array[] = []
      let bytes = 0
      let overflow = false
      for await (const chunk of child.stdout) {
        bytes += chunk.byteLength
        if (bytes > maxBytes) {
          overflow = true
          child.kill()
          break
        }
        chunks.push(chunk)
      }
      const exitCode = await child.exited
      if (signal.aborted) throw signal.reason
      if (overflow) {
        throw new ComputeFailure(
          "resource_exhausted",
          `${this.name} wrote more than ${maxBytes} bytes`,
        )
      }
      return { stdout: Buffer.concat(chunks).toString("utf8"), exitCode }
    } catch (err) {
      child.kill()
      await child.exited
      if (signal.aborted) throw signal.reason
      throw err
    } finally {
      signal.removeEventListener("abort", kill)
      this.#live.delete(child)
    }
  }
}

/** The single JSON line a program wrote, or undefined when it wrote anything else. */
function parseLine(stdout: string): unknown {
  const lines = stdout.split("\n").filter((line) => line.trim() !== "")
  if (lines.length !== 1) return undefined
  try {
    return JSON.parse(lines[0]!)
  } catch {
    return undefined
  }
}
