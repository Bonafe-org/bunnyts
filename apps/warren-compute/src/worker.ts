/** Turns a compute registry into what a Warren worker needs: task handlers and labels. */
import {
  backendLabel,
  capabilityLabel,
  ComputeFailure,
  computeKind,
  ComputeRequest,
} from "bunny-warren/compute"
import { PermanentFailure, type TaskHandler } from "bunny-warren/worker"
import { z } from "zod"
import type { ComputeRegistry } from "./backend.ts"
import { IndexClient, IndexRequestFailed } from "./index/client.ts"
import { indexRepository } from "./index/indexer.ts"

/** Task kind that brings a repository's index up to date, and the label it is routed by. */
export const INDEX_KIND = "repository.index"
export const INDEX_LABEL = "repository-index"

const IndexInput = z.strictObject({
  /** Absolute path of the work tree on the worker. Must be inside an authorised root. */
  root: z.string().min(1).max(4096),
  /** Name of the repository in the task's project. */
  name: z.string().min(1).max(63),
  full: z.boolean().optional(),
  exclude: z.array(z.string().min(1).max(256)).max(64).optional(),
})

export interface IndexHandlerOptions {
  readonly registry: ComputeRegistry
  /**
   * Warren's HTTP API and the worker's own token. The index is written as the worker,
   * which must be a member of the project: a task's execution credential cannot write.
   */
  readonly warren: { readonly url: string; readonly token: string }
}

/** Runs the indexer for a `repository.index` task and returns its report. */
export function indexHandler(options: IndexHandlerOptions): TaskHandler {
  return async ({ task, signal }) => {
    const input = IndexInput.safeParse(task.input)
    if (!input.success) {
      throw new PermanentFailure("invalid_input: task input is not a repository.index request")
    }
    try {
      const report = await indexRepository({
        client: new IndexClient({ ...options.warren, projectId: task.projectId }),
        registry: options.registry,
        root: input.data.root,
        name: input.data.name,
        signal,
        ...(input.data.full !== undefined && { full: input.data.full }),
        ...(input.data.exclude !== undefined && { exclude: input.data.exclude }),
      })
      return { ...report }
    } catch (err) {
      if (err instanceof ComputeFailure && !err.retryable) {
        throw new PermanentFailure(`${err.code}: ${err.message}`)
      }
      // Warren refused the request itself: trying again would be refused again.
      if (err instanceof IndexRequestFailed && err.status >= 400 && err.status < 500) {
        throw new PermanentFailure(`${err.code}: warren refused the index request`)
      }
      throw err instanceof ComputeFailure ? new Error(`${err.code}: ${err.message}`) : err
    }
  }
}

/** One handler per capability the registry can run now, keyed by task kind. */
export function computeHandlers(registry: ComputeRegistry): Record<string, TaskHandler> {
  const handlers: Record<string, TaskHandler> = {}
  for (const capability of registry.capabilities()) {
    handlers[computeKind(capability)] = async ({ task, signal }) => {
      const request = ComputeRequest.safeParse(task.input)
      if (!request.success || request.data.capability !== capability) {
        throw new PermanentFailure(`invalid_input: task input is not a ${capability} request`)
      }
      try {
        return await registry.execute(task.id, request.data, signal)
      } catch (err) {
        if (err instanceof ComputeFailure && !err.retryable) {
          throw new PermanentFailure(`${err.code}: ${err.message}`)
        }
        throw err instanceof ComputeFailure ? new Error(`${err.code}: ${err.message}`) : err
      }
    }
  }
  return handlers
}

/** Labels to register with: one per capability, one per available backend. */
export function computeLabels(registry: ComputeRegistry): string[] {
  return [...registry.capabilities().map(capabilityLabel), ...registry.backends().map(backendLabel)]
}
