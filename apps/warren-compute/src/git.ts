/**
 * The one place git is started: an argument array, a minimal environment, a bounded
 * amount of output, and a kill when the request is abandoned.
 */
import { ComputeFailure } from "bunny-warren/compute"

/** Thrown when the git program cannot be started at all. */
export class GitUnavailable extends Error {
  constructor() {
    super("git is not available")
    this.name = "GitUnavailable"
  }
}

export interface GitOptions {
  /** Program to start. Operator configuration, never request data. */
  readonly program: string
  /** Working directory: a root the registry already resolved and authorised. */
  readonly cwd: string
  readonly signal: AbortSignal
  /** Output beyond this stops git and fails the request. Default 32 MiB. */
  readonly maxBytes?: number
}

export interface GitOutput {
  readonly exitCode: number
  readonly stdout: Buffer
}

const DEFAULT_MAX_BYTES = 32 * 1024 * 1024

/**
 * Settings given on the command line, so they win over the repository's own file:
 * no file-system monitor (it names a program to run) and no pager.
 */
const FIXED_CONFIG: readonly string[] = ["-c", "core.fsmonitor=false", "-c", "core.pager=cat"]

/**
 * No credential, no user or system configuration, no prompt and no lock taken on the
 * index. `PATH` is needed to find git and its helpers; pathspecs are taken literally so
 * a path starting with `:` is a path, not pathspec magic.
 */
function gitEnvironment(): Record<string, string> {
  const env: Record<string, string> = {
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
    GIT_TERMINAL_PROMPT: "0",
    GIT_OPTIONAL_LOCKS: "0",
    GIT_LITERAL_PATHSPECS: "1",
    LC_ALL: "C",
  }
  const path = process.env["PATH"] ?? process.env["Path"]
  if (path !== undefined) env["PATH"] = path
  if (process.platform === "win32") {
    env["SystemRoot"] = process.env["SystemRoot"] ?? "C:\\Windows"
  }
  return env
}

/**
 * Runs `git <args>` in `cwd` and returns what it wrote once it has exited. `args` must
 * be built from validated values only; put `--` before any path.
 */
export async function runGit(args: readonly string[], options: GitOptions): Promise<GitOutput> {
  const { signal } = options
  signal.throwIfAborted()
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES
  let child: Bun.Subprocess<"ignore", "pipe", "ignore">
  try {
    child = Bun.spawn([options.program, ...FIXED_CONFIG, ...args], {
      cwd: options.cwd,
      env: gitEnvironment(),
      stdin: "ignore",
      stdout: "pipe",
      stderr: "ignore",
    })
  } catch {
    throw new GitUnavailable()
  }
  const kill = (): void => child.kill()
  signal.addEventListener("abort", kill, { once: true })
  try {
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
      throw new ComputeFailure("resource_exhausted", `git wrote more than ${maxBytes} bytes`)
    }
    return { exitCode, stdout: Buffer.concat(chunks) }
  } catch (err) {
    child.kill()
    await child.exited
    if (signal.aborted) throw signal.reason
    throw err
  } finally {
    signal.removeEventListener("abort", kill)
  }
}

/** The NUL-separated fields of `-z` output, without the empty one after the last NUL. */
export function nulFields(stdout: Buffer): string[] {
  const fields = stdout.toString("utf8").split("\0")
  if (fields.at(-1) === "") fields.pop()
  return fields
}

/** True when `cwd` is inside a git work tree. False when it is not, or git is missing. */
export async function isWorkTree(options: GitOptions): Promise<boolean> {
  try {
    const { exitCode, stdout } = await runGit(["rev-parse", "--is-inside-work-tree"], {
      ...options,
      maxBytes: 1024,
    })
    return exitCode === 0 && stdout.toString("utf8").trim() === "true"
  } catch (err) {
    if (err instanceof GitUnavailable) return false
    throw err
  }
}
