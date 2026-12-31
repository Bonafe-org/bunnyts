/**
 * One container per execution, through the `docker` program: an argument array, never a
 * shell. The container has no network, a read-only root, no capabilities, no way to gain
 * privileges, and limits on memory, processors, processes and time.
 */
import type { Plan } from "./policy.ts"

export interface Outcome {
  /** How it ended. `exited` includes a non-zero exit: the command ran and said so. */
  readonly outcome: "exited" | "timed_out" | "out_of_memory" | "cancelled"
  readonly exitCode: number | null
  readonly stdout: string
  readonly stderr: string
  /** Output beyond the limit was dropped. */
  readonly truncated: boolean
  readonly durationMs: number
}

/** The container engine could not do its part. Another attempt may succeed. */
export class EngineError extends Error {}

export interface Engine {
  /** The `docker` program to start. */
  readonly bin: string
  /** Value of the label every container of this worker carries. */
  readonly owner: string
}

const LABEL = "warren.sandbox.owner"

/** A name that is the same for every attempt at a task, so a second start replaces the first. */
export function containerName(taskId: string): string {
  if (!/^[0-9a-f-]{36}$/.test(taskId)) throw new Error("task id is not a uuid")
  return `warren-sbx-${taskId}`
}

/** The `docker run` arguments for a plan. Exported so tests can check what is asked for. */
export function runArgs(engine: Engine, name: string, p: Plan): string[] {
  const args = [
    "run",
    "--name",
    name,
    "--label",
    `${LABEL}=${engine.owner}`,
    "--interactive",
    "--pull",
    "never",
    "--network",
    "none",
    "--read-only",
    "--cap-drop",
    "ALL",
    "--security-opt",
    "no-new-privileges",
    "--ipc",
    "none",
    "--init",
    "--log-driver",
    "none",
    "--hostname",
    "sandbox",
    "--user",
    p.user,
    "--memory",
    `${p.limits.memoryMb}m`,
    // Equal to --memory: no swap, so the memory limit is the limit.
    "--memory-swap",
    `${p.limits.memoryMb}m`,
    "--cpus",
    String(p.limits.cpus),
    "--pids-limit",
    String(p.limits.pids),
    "--tmpfs",
    `/tmp:rw,nosuid,nodev,size=${p.scratchMb}m,mode=1777`,
    "--env",
    "HOME=/tmp",
    "--env",
    "TMPDIR=/tmp",
  ]
  if (p.workspace !== null) {
    args.push("--mount", `type=bind,source=${p.workspace},target=/workspace,readonly`)
    args.push("--workdir", "/workspace")
  } else {
    args.push("--workdir", "/tmp")
  }
  // After the image nothing is read as an option by docker.
  args.push(p.image, ...p.command)
  return args
}

async function docker(
  engine: Engine,
  args: string[],
): Promise<{ code: number; out: string; err: string }> {
  let proc: Bun.Subprocess<"ignore", "pipe", "pipe">
  try {
    proc = Bun.spawn([engine.bin, ...args], {
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
      env: engineEnv(),
    })
  } catch (err) {
    throw new EngineError(`cannot start ${engine.bin}: ${(err as Error).message}`)
  }
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])
  return { code, out, err }
}

/** What the docker client itself needs to find its engine. Nothing of this reaches a container. */
function engineEnv(): Record<string, string> {
  const env: Record<string, string> = {}
  for (const key of [
    "PATH",
    "Path",
    "HOME",
    "USERPROFILE",
    "SystemRoot",
    "ProgramData",
    "ProgramFiles",
    "DOCKER_HOST",
    "DOCKER_CONTEXT",
    "DOCKER_CONFIG",
    "DOCKER_TLS_VERIFY",
    "DOCKER_CERT_PATH",
    "XDG_RUNTIME_DIR",
  ]) {
    const value = process.env[key]
    if (value !== undefined) env[key] = value
  }
  // Git Bash on Windows rewrites arguments that look like paths. Not here.
  env["MSYS_NO_PATHCONV"] = "1"
  return env
}

/** Reads a stream to its end, keeping at most `limit` bytes. */
async function capped(
  stream: ReadableStream<Uint8Array>,
  limit: number,
): Promise<{ text: string; cut: boolean }> {
  const kept: Uint8Array[] = []
  let size = 0
  let cut = false
  for await (const chunk of stream) {
    if (size < limit) {
      const room = limit - size
      kept.push(chunk.length > room ? chunk.subarray(0, room) : chunk)
      size += Math.min(chunk.length, room)
      if (chunk.length > room) cut = true
    } else if (chunk.length > 0) {
      cut = true
    }
  }
  return { text: new TextDecoder().decode(Buffer.concat(kept)), cut }
}

/** 128 + SIGKILL: what a container exits with when the kernel kills its command. */
const KILLED = 137

/**
 * How a container that nobody stopped ended, from the engine's `OOMKilled` flag and exit
 * code. The flag alone is not enough: the engine learns of the kill from an event it can
 * miss when the container ends at the same moment, and then the flag stays false for good.
 * With no one else to send it, a SIGKILL is taken to be the kernel's, for memory.
 */
export function ending(
  oomKilled: boolean,
  exitCode: number,
): { outcome: "exited" | "out_of_memory"; exitCode: number } {
  return { outcome: oomKilled || exitCode === KILLED ? "out_of_memory" : "exited", exitCode }
}

/** Removes the container of this name, running or not. Fine when there is none. */
export async function remove(engine: Engine, name: string): Promise<void> {
  await docker(engine, ["rm", "--force", "--volumes", name])
}

/** Whether the engine answers and has the image. Used before taking work. */
export async function hasImage(engine: Engine, image: string): Promise<boolean> {
  const r = await docker(engine, ["image", "inspect", "--format", "{{.Id}}", image])
  return r.code === 0
}

/**
 * Removes every container this worker left behind, as after a crash. Returns how many.
 * Call once at start, before taking work: it would also remove one that is running.
 */
export async function sweep(engine: Engine): Promise<number> {
  const listed = await docker(engine, [
    "ps",
    "--all",
    "--quiet",
    "--filter",
    `label=${LABEL}=${engine.owner}`,
  ])
  if (listed.code !== 0)
    throw new EngineError(`docker ps failed: ${listed.err.trim().slice(0, 300)}`)
  const ids = listed.out.split(/\s+/).filter((id) => /^[0-9a-f]{6,64}$/.test(id))
  if (ids.length > 0) await docker(engine, ["rm", "--force", "--volumes", ...ids])
  return ids.length
}

/**
 * Runs the plan in a container named after the task and removes the container before
 * returning, however it ended. A container of the same name left by an earlier attempt
 * is removed first, so one task never has two.
 */
export async function run(
  engine: Engine,
  taskId: string,
  p: Plan,
  signal: AbortSignal,
): Promise<Outcome> {
  const name = containerName(taskId)
  await remove(engine, name)
  if (signal.aborted)
    return {
      outcome: "cancelled",
      exitCode: null,
      stdout: "",
      stderr: "",
      truncated: false,
      durationMs: 0,
    }

  const started = performance.now()
  let proc: Bun.Subprocess<"pipe", "pipe", "pipe">
  try {
    proc = Bun.spawn([engine.bin, ...runArgs(engine, name, p)], {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
      env: engineEnv(),
    })
  } catch (err) {
    throw new EngineError(`cannot start ${engine.bin}: ${(err as Error).message}`)
  }

  let stopped: "timed_out" | "cancelled" | null = null
  const stop = (why: "timed_out" | "cancelled") => {
    if (stopped !== null) return
    stopped = why
    // The client process is only attached; the container has to be killed by name.
    void docker(engine, ["kill", name]).catch(() => {})
  }
  const timer = setTimeout(() => stop("timed_out"), p.limits.timeoutMs)
  const onAbort = () => stop("cancelled")
  signal.addEventListener("abort", onAbort, { once: true })

  try {
    try {
      proc.stdin.write(p.stdin)
      await proc.stdin.end()
    } catch {
      // The container may be gone before it read anything; its exit says what happened.
    }
    const [out, err, code] = await Promise.all([
      capped(proc.stdout, p.limits.outputBytes),
      capped(proc.stderr, p.limits.outputBytes),
      proc.exited,
    ])
    const durationMs = Math.round(performance.now() - started)
    const state = await docker(engine, [
      "inspect",
      "--format",
      "{{.State.OOMKilled}} {{.State.ExitCode}}",
      name,
    ])
    const base = { stdout: out.text, stderr: err.text, truncated: out.cut || err.cut, durationMs }
    if (stopped !== null) return { ...base, outcome: stopped, exitCode: null }
    if (state.code !== 0) {
      // No container to ask: docker itself failed (125), or the engine is gone.
      throw new EngineError(
        `container did not run (exit ${code}): ${err.text.trim().slice(0, 300)}`,
      )
    }
    const [oom, exit] = state.out.trim().split(" ")
    return { ...base, ...ending(oom === "true", Number(exit)) }
  } finally {
    clearTimeout(timer)
    signal.removeEventListener("abort", onAbort)
    await remove(engine, name)
  }
}
