/** Turns a compute registry into what a Warren worker needs: task handlers and labels. */
import {
  backendLabel,
  capabilityLabel,
  ComputeFailure,
  computeKind,
  ComputeRequest,
} from "bunny-warren/compute"
import { PermanentFailure, type TaskHandler } from "bunny-warren/worker"
import type { ComputeRegistry } from "./backend.ts"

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
