/** What one capability's implementation receives and returns. */
import type { BackendOutput, BackendRequest } from "../backend.ts"

export interface RunContext {
  /** The git program to start, as the operator configured it. */
  readonly git: string
}

export type Run = (
  request: BackendRequest,
  signal: AbortSignal,
  context: RunContext,
) => Promise<BackendOutput>
