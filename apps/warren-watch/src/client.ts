import { assertTokenSafeUrl, type Redacted, reveal } from "bunny-warren/worker"
import { ApiError, type StoredEvent, type TaskRecord, type WorkerView } from "./api.ts"

export {
  ApiError,
  type Envelope,
  type ProjectReader,
  type StoredEvent,
  type TaskRecord,
  type WorkerView,
} from "./api.ts"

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
