/** The shapes Warren's HTTP API returns, with nothing that needs a terminal or Bun. */
export interface Envelope {
  readonly id: string
  readonly type: string
  readonly schemaVersion?: number
  readonly correlationId?: string
  readonly causationId?: string
  readonly time: string
  readonly actor: { readonly id: string; readonly kind: string }
  readonly context?: Readonly<Record<string, string | undefined>>
  readonly payload: Readonly<Record<string, unknown>>
}

export interface StoredEvent {
  readonly seq: string
  readonly envelope: Envelope
}

export interface WorkerView {
  readonly id: string
  readonly name: string
  readonly status: "online" | "offline"
  readonly labels: readonly string[]
  readonly slots: number
  readonly activeLeases: number
  readonly lastSeenAt: string | null
}

/** A response Warren refused. `retryAfterSeconds` is set when it said when to come back. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly retryAfterSeconds: number | undefined,
  ) {
    super(`${status} ${code}`)
    this.name = "ApiError"
  }

  /** The request will not succeed by trying again: bad token, no access, no such project. */
  get permanent(): boolean {
    return this.status === 401 || this.status === 403 || this.status === 404
  }
}

export interface TaskRecord {
  readonly id: string
  readonly kind: string
  readonly state: string
  readonly input: Record<string, unknown>
  readonly requiredLabels: readonly string[]
  readonly maxAttempts: number
}

/** What following a project needs from a client. A browser client fits as well. */
export interface ProjectReader {
  events(
    projectId: string,
    after: string,
    limit: number,
    signal?: AbortSignal,
  ): Promise<{ events: StoredEvent[]; next: string }>
  workers(projectId: string, signal?: AbortSignal): Promise<WorkerView[]>
}
