/** Warren's HTTP API from a browser page: reads, a person's decisions and messages. */
import {
  ApiError,
  type ProjectReader,
  type StoredEvent,
  type TaskRecord,
  type WorkerView,
} from "bunny-warren-watch/api"
import type { GithubAccount } from "./github.ts"

export { ApiError }

/** Where a Warren started with its defaults listens. */
export const DEFAULT_WARREN_URL = "http://127.0.0.1:2999"

/** Hosts that never leave this machine. */
function isLoopback(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "")
  return host === "localhost" || host === "::1" || /^127(\.\d{1,3}){3}$/.test(host)
}

/** Why an address cannot be used, for a page that says it in its own language. */
export type AddressProblem = "invalid" | "credentials" | "query" | "insecure"

/**
 * The address without anything after the host, or a reason it cannot be used. A token
 * is only sent over TLS, or to this machine.
 */
export function warrenBaseUrl(
  value: string,
): { url: string } | { problem: string; reason: AddressProblem } {
  let parsed: URL
  try {
    parsed = new URL(value.trim())
  } catch {
    return { problem: "not an address such as http://127.0.0.1:2999", reason: "invalid" }
  }
  if (parsed.username !== "" || parsed.password !== "") {
    return { problem: "the address must not carry credentials", reason: "credentials" }
  }
  if (parsed.search !== "" || parsed.hash !== "") {
    return { problem: "the address must not carry a query or a fragment", reason: "query" }
  }
  const tls = parsed.protocol === "https:"
  if (!tls && !(parsed.protocol === "http:" && isLoopback(parsed.hostname))) {
    return { problem: "a Warren on another machine must be reached over https", reason: "insecure" }
  }
  return { url: `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}` }
}

export type Recipient =
  | { readonly kind: "project" }
  | { readonly kind: "actor"; readonly actorId: string }
  | { readonly kind: "task"; readonly taskId: string }

export interface Member {
  readonly actorId: string
  readonly kind: "human" | "agent" | "worker" | "service"
  readonly name: string
  readonly role: "owner" | "member" | "reader"
  /** The GitHub account the member proved it holds a token of, if any. */
  readonly github: GithubAccount | null
}

export interface SentMessage {
  readonly id: string
  readonly to: Recipient
  readonly text: string
  readonly by: string
  readonly at: string
}

export interface ProjectSummary {
  readonly id: string
  readonly slug: string
  readonly name: string
  /** The project's GitHub repository, as `owner/name`. */
  readonly repository: string | null
}

/** Ids come from typed input; only a UUID may become part of a path. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function pathId(id: string): string {
  if (!UUID.test(id)) throw new ApiError(404, "not_found", undefined)
  return id.toLowerCase()
}

/**
 * Whether a Warren answers at this address and lets this page read it. A refusal for
 * any reason looks the same to a page (the browser hides which), so this is yes or no.
 */
export async function reachable(baseUrl: string, signal?: AbortSignal): Promise<boolean> {
  const base = warrenBaseUrl(baseUrl)
  if ("problem" in base) return false
  try {
    const res = await fetch(`${base.url}/healthz`, {
      redirect: "error",
      cache: "no-store",
      credentials: "omit",
      ...(signal !== undefined && { signal }),
    })
    return res.ok
  } catch {
    return false
  }
}

/**
 * One connection's worth of access. The token is held in a private field: it is not on
 * the object for a debugger's property list, `JSON.stringify` or a log to find, and it
 * is never written to storage or to an address.
 */
export class PanelClient implements ProjectReader {
  readonly #base: string
  readonly #token: string

  constructor(baseUrl: string, token: string) {
    const base = warrenBaseUrl(baseUrl)
    if ("problem" in base) throw new Error(base.problem)
    this.#base = base.url
    this.#token = token
  }

  get baseUrl(): string {
    return this.#base
  }

  async #call(
    method: "GET" | "POST",
    path: string,
    options: { readonly body?: unknown; readonly signal?: AbortSignal } = {},
  ): Promise<any> {
    const res = await fetch(`${this.#base}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.#token}`,
        ...(options.body !== undefined && { "content-type": "application/json" }),
      },
      ...(options.body !== undefined && { body: JSON.stringify(options.body) }),
      // A redirect could carry the token to another host.
      redirect: "error",
      cache: "no-store",
      // The token is the only credential; cookies of the Warren's origin stay out.
      credentials: "omit",
      referrerPolicy: "no-referrer",
      ...(options.signal !== undefined && { signal: options.signal }),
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

  async project(id: string, signal?: AbortSignal): Promise<ProjectSummary> {
    return (await this.#call("GET", `/v1/projects/${pathId(id)}`, { ...(signal && { signal }) }))
      .project
  }

  async events(
    projectId: string,
    after: string,
    limit: number,
    signal?: AbortSignal,
  ): Promise<{ events: StoredEvent[]; next: string }> {
    const query = new URLSearchParams({ after, limit: String(limit) })
    return this.#call("GET", `/v1/projects/${pathId(projectId)}/events?${query}`, {
      ...(signal && { signal }),
    })
  }

  async workers(projectId: string, signal?: AbortSignal): Promise<WorkerView[]> {
    return (
      await this.#call("GET", `/v1/projects/${pathId(projectId)}/workers`, {
        ...(signal && { signal }),
      })
    ).workers
  }

  /** Everyone in the project who can still act, by name. */
  async members(projectId: string, signal?: AbortSignal): Promise<Member[]> {
    return (
      await this.#call("GET", `/v1/projects/${pathId(projectId)}/members`, {
        ...(signal && { signal }),
      })
    ).members
  }

  /** The task as stored, including the input a worker would be given. */
  async task(projectId: string, taskId: string): Promise<TaskRecord> {
    return (await this.#call("GET", `/v1/projects/${pathId(projectId)}/tasks/${pathId(taskId)}`))
      .task
  }

  /** Approves or rejects a proposed task. Warren accepts this only from a person. */
  async decide(
    projectId: string,
    taskId: string,
    verdict: "approve" | "reject",
    note?: string,
  ): Promise<void> {
    await this.#call(
      "POST",
      `/v1/projects/${pathId(projectId)}/tasks/${pathId(taskId)}/${verdict}`,
      note === undefined || note === "" ? {} : { body: { note } },
    )
  }

  /** Asks for a task to stop. */
  async cancel(projectId: string, taskId: string): Promise<void> {
    await this.#call("POST", `/v1/projects/${pathId(projectId)}/tasks/${pathId(taskId)}/cancel`)
  }

  /**
   * Sends a message in the person's name. `id` is chosen by the caller so that sending
   * again after a lost answer stores nothing new.
   */
  async sendMessage(
    projectId: string,
    message: { readonly id: string; readonly to: Recipient; readonly text: string },
  ): Promise<SentMessage> {
    const sent = await this.#call("POST", `/v1/projects/${pathId(projectId)}/interventions`, {
      body: { id: message.id, kind: "message", to: message.to, text: message.text },
    })
    return sent.intervention
  }
}
