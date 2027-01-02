/**
 * Tools that let an agent ask for a command to be run (ADR 0028). The agent never runs
 * anything: the tool proposes a `sandbox.exec` task, a person approves or rejects it,
 * and a sandbox worker runs it in a container (ADR 0025). The agent chooses the command;
 * the profile and the workspace are fixed by whoever builds the tool.
 *
 * Warren must be started with WARREN_EXECUTION_PROPOSE_KINDS=sandbox.exec.
 */
import { tool } from "@langchain/core/tools"
import { assertTokenSafeUrl, reveal } from "bunny-warren/worker"
import { z } from "zod"
import { currentExecution, type Execution } from "./execution.ts"
import { uuidFor } from "./ids.ts"

export interface CommandToolsOptions {
  /** Base URL of the Warren API. */
  readonly warren: { readonly baseUrl: string }
  /** Sandbox profile every command runs under. */
  readonly profile: string
  /** Host directory shown read-only at /workspace, if the profile allows one. */
  readonly workspace?: string
  /** What the profile allows, in words for the model: programs, what the workspace holds. */
  readonly describe?: string
  /**
   * How long one call waits for the approval and the run. The execution's own time limit
   * also counts while it waits. Default 10 minutes.
   */
  readonly waitMs?: number
  /** Default 2 seconds. */
  readonly pollMs?: number
  /** Characters of each output stream the agent sees; the task keeps the rest. Default 8000. */
  readonly maxOutputChars?: number
}

interface TaskView {
  readonly id: string
  readonly state: string
  readonly result: Record<string, unknown> | null
  readonly error: string | null
  readonly decisionNote: string | null
}

const ENDED = new Set(["succeeded", "failed", "cancelled", "rejected"])

export function commandTools(options: CommandToolsOptions) {
  assertTokenSafeUrl(options.warren.baseUrl)
  const base = options.warren.baseUrl.replace(/\/$/, "")
  const waitMs = Math.max(0, options.waitMs ?? 600_000)
  const pollMs = Math.max(50, options.pollMs ?? 2000)
  const most = Math.max(200, Math.trunc(options.maxOutputChars ?? 8000))

  const here = (): Execution => {
    const execution = currentExecution()
    if (execution === undefined) throw new Error("command tools only work inside a Warren task")
    return execution
  }

  async function api(
    execution: Execution,
    method: string,
    path: string,
    signal: AbortSignal | null,
    body?: unknown,
  ): Promise<{ status: number; json: any }> {
    const limit = AbortSignal.timeout(15_000)
    const res = await fetch(`${base}/v1/projects/${execution.projectId}/tasks${path}`, {
      method,
      headers: { authorization: `Bearer ${reveal(execution.credential)}` },
      // A redirect could carry the token to another host.
      redirect: "error",
      signal: signal === null ? limit : AbortSignal.any([signal, limit]),
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    return { status: res.status, json: await res.json().catch(() => null) }
  }

  /** Keeps the start and the end: errors are usually last, context first. */
  const clip = (value: unknown): string => {
    const text = typeof value === "string" ? value : ""
    if (text.length <= most) return text
    const half = Math.floor(most / 2)
    return `${text.slice(0, half)}\n[... ${text.length - 2 * half} characters left out ...]\n${text.slice(-half)}`
  }

  const describe = (task: TaskView): string => {
    if (task.state === "rejected") {
      return `A person rejected this command${task.decisionNote === null ? "" : `: ${task.decisionNote}`}. Do not ask for it again unchanged.`
    }
    if (task.state === "cancelled") return "The command was cancelled before it finished."
    if (task.state === "failed") return `The command could not be run: ${task.error ?? "unknown"}`
    const r = task.result ?? {}
    const how =
      r["outcome"] === "exited" ? `exit code ${String(r["exitCode"])}` : String(r["outcome"])
    return [
      `Command finished: ${how}${r["truncated"] === true ? " (output was cut at the limit)" : ""}`,
      `--- stdout\n${clip(r["stdout"])}`,
      `--- stderr\n${clip(r["stderr"])}`,
    ].join("\n")
  }

  /** Polls until the task ends or the wait is over. Cancels it if the execution stops. */
  async function settle(execution: Execution, first: TaskView, signal: AbortSignal) {
    let task = first
    const until = Date.now() + waitMs
    try {
      while (!ENDED.has(task.state)) {
        signal.throwIfAborted()
        const left = until - Date.now()
        if (left <= 0) {
          const why =
            task.state === "proposed" ? "still waiting for a person to approve it" : "not finished"
          return `The command is ${why}. Its id is ${task.id}; ask command_result for it later.`
        }
        await pause(Math.min(pollMs, left), signal)
        const r = await api(execution, "GET", `/${task.id}`, signal).catch((err: unknown) => {
          signal.throwIfAborted()
          return { status: 0, json: err }
        })
        // Too many requests, or Warren restarting: the task is still there.
        if (r.status === 0 || r.status === 429 || r.status >= 500) continue
        if (r.status !== 200) throw new Error(`reading the command failed with status ${r.status}`)
        task = r.json.task as TaskView
      }
      return describe(task)
    } catch (err) {
      // Nobody is left to read the answer. If the lease is gone this is refused, which is
      // right: the next attempt finds the same task and goes on waiting for it.
      if (signal.aborted) {
        await api(execution, "POST", `/${task.id}/cancel`, null).catch(() => null)
      }
      throw err
    }
  }

  const signalOf = (execution: Execution, given: AbortSignal | undefined): AbortSignal =>
    given === undefined ? execution.signal : AbortSignal.any([execution.signal, given])

  return [
    tool(
      async (input: { command: string[]; stdin?: string }, config): Promise<string> => {
        const execution = here()
        const signal = signalOf(execution, config?.signal)
        const request = {
          profile: options.profile,
          command: input.command,
          ...(input.stdin !== undefined && { stdin: input.stdin }),
          ...(options.workspace !== undefined && { workspace: options.workspace }),
        }
        // The same call of the same task gives the same id, so a step repeated after a
        // crash finds the command it already asked for instead of asking again.
        const callId = (config as { toolCall?: { id?: string } } | undefined)?.toolCall?.id ?? ""
        const id = uuidFor(`command:${execution.taskId}:${callId}:${JSON.stringify(request)}`)
        const r = await api(execution, "POST", "", signal, {
          id,
          kind: "sandbox.exec",
          requiredLabels: [`sandbox:${options.profile}`],
          input: request,
        })
        if (r.status === 422) {
          return `Warren refused the request: ${String(r.json?.error?.message ?? "invalid")}`
        }
        if (r.status === 403) {
          throw new Error(
            "Warren does not let executions propose commands (WARREN_EXECUTION_PROPOSE_KINDS)",
          )
        }
        if (r.status !== 200 && r.status !== 201) {
          throw new Error(`proposing the command failed with status ${r.status}`)
        }
        return settle(execution, r.json.task as TaskView, signal)
      },
      {
        name: "run_command",
        description: [
          "Ask for a command to be run in an isolated container and wait for its output. A person must approve every command first, so ask only for what you need and combine steps when you can.",
          "The command is a program and its arguments, not a shell line. There is no network; only /tmp can be written and it is gone afterwards.",
          options.workspace === undefined ? "" : "The project is at /workspace, read-only.",
          options.describe ?? "",
        ]
          .filter((s) => s !== "")
          .join(" "),
        schema: z.object({
          command: z.array(z.string().max(4096)).min(1).max(64).describe("Program, then arguments"),
          stdin: z.string().max(65_536).optional().describe("Text given to standard input"),
        }),
      },
    ),
    tool(
      async (input: { id: string }, config): Promise<string> => {
        const execution = here()
        const signal = signalOf(execution, config?.signal)
        const r = await api(execution, "GET", `/${input.id}`, signal)
        if (r.status === 404) return "There is no such command in this task."
        if (r.status !== 200) throw new Error(`reading the command failed with status ${r.status}`)
        return settle(execution, r.json.task as TaskView, signal)
      },
      {
        name: "command_result",
        description:
          "Wait again for a command that run_command said was not finished yet, by its id.",
        schema: z.object({ id: z.uuid() }),
      },
    ),
  ]
}

async function pause(ms: number, signal: AbortSignal): Promise<void> {
  await new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer)
      signal.removeEventListener("abort", done)
      resolve()
    }
    const timer = setTimeout(done, ms)
    signal.addEventListener("abort", done, { once: true })
  })
  signal.throwIfAborted()
}
