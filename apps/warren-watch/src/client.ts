import { assertTokenSafeUrl, type Redacted, reveal } from "bunny-warren/worker"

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

export interface ClientOptions {
  readonly baseUrl: string
  readonly token: Redacted<string>
}

/**
 * What the viewer needs: reads, and a person's decision on a proposed task. Uses the
 * public HTTP API and nothing else.
 */
export class WarrenClient {
  readonly #base: string
  readonly #token: Redacted<string>

  constructor(o: ClientOptions) {
    assertTokenSafeUrl(o.baseUrl)
    this.#base = o.baseUrl.replace(/\/+$/, "")
    this.#token = o.token
  }

  #get(path: string, signal?: AbortSignal): Promise<any> {
    return this.#call("GET", path, signal)
  }

  async #call(method: "GET" | "POST", path: string, signal?: AbortSignal): Promise<any> {
    const res = await fetch(`${this.#base}${path}`, {
      method,
      headers: { authorization: `Bearer ${reveal(this.#token)}` },
      // A redirect could carry the token to another host.
      redirect: "error",
      ...(signal !== undefined && { signal }),
    })
    const body: any = await res.json().catch(() => null)
    if (!res.ok) {
      const retry = Number(res.headers.get("retry-after"))
      throw new ApiError(
        res.status,
        String(body?.error?.code ?? "error"),
        Number.isFinite(retry) && retry > 0 ? retry : undefined,
      )
    }
    return body
  }

  async project(
    id: string,
    signal?: AbortSignal,
  ): Promise<{ id: string; slug: string; name: string }> {
    return (await this.#get(`/v1/projects/${id}`, signal)).project
  }

  async events(
    projectId: string,
    after: string,
    limit: number,
    signal?: AbortSignal,
  ): Promise<{ events: StoredEvent[]; next: string }> {
    return this.#get(`/v1/projects/${projectId}/events?after=${after}&limit=${limit}`, signal)
  }

  async workers(projectId: string, signal?: AbortSignal): Promise<WorkerView[]> {
    return (await this.#get(`/v1/projects/${projectId}/workers`, signal)).workers
  }

  /** The task as stored, including the input a worker would be given. */
  async task(projectId: string, taskId: string): Promise<TaskRecord> {
    return (await this.#get(`/v1/projects/${projectId}/tasks/${taskId}`)).task
  }

  /** Approves or rejects a proposed task. Warren accepts this only from a person. */
  async decide(projectId: string, taskId: string, verdict: "approve" | "reject"): Promise<void> {
    await this.#call("POST", `/v1/projects/${projectId}/tasks/${taskId}/${verdict}`)
  }
}
