/**
 * Which task execution the running code belongs to. The adapter sets it around a graph
 * run, so a tool built once can act with the credential of whichever task called it,
 * without the credential ever being part of the graph's state or its checkpoints.
 */
import { AsyncLocalStorage } from "node:async_hooks"
import type { TaskContext } from "bunny-warren/worker"

export interface Execution {
  /** The lease's own token. Printing it shows `<redacted>`. */
  readonly credential: TaskContext["credential"]
  readonly projectId: string
  readonly taskId: string
  /** Aborted when the task is cancelled or the lease is lost. */
  readonly signal: AbortSignal
}

let storage: AsyncLocalStorage<Execution> | undefined
const scope = (): AsyncLocalStorage<Execution> => (storage ??= new AsyncLocalStorage<Execution>())

export function withinExecution<T>(execution: Execution, work: () => Promise<T>): Promise<T> {
  return scope().run(execution, work)
}

/** The execution the caller runs in, or undefined outside a task. */
export function currentExecution(): Execution | undefined {
  return scope().getStore()
}
