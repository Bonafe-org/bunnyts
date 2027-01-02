/** Calls Warren's repository index routes over HTTP. Documented in warren/docs/repository.md. */
import type { FileInput } from "bunny-warren/repository"
import { assertTokenSafeUrl } from "bunny-warren/worker"

export interface StoredFile {
  readonly path: string
  readonly hash: string
  readonly indexedAt: string
}

export interface SnapshotCounts {
  readonly files: number
  readonly symbols: number
  readonly edges: number
  readonly added: number
  readonly changed: number
  readonly removed: number
  readonly unchanged: number
}

export interface Snapshot {
  readonly id: string
  readonly state: "building" | "complete" | "abandoned"
  readonly startedAt: string
  readonly counts: SnapshotCounts | null
}

export interface BatchOutcome {
  readonly files: number
  readonly unchanged: number
  readonly unknown: readonly string[]
}

/** Warren answered with an error. Carries its status and code, never the request. */
export class IndexRequestFailed extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(`warren answered ${status} ${code}: ${message}`)
    this.name = "IndexRequestFailed"
    this.status = status
    this.code = code
  }
}

export interface IndexClientOptions {
  /** Base URL of Warren's HTTP API, such as `http://127.0.0.1:2999`. */
  readonly url: string
  /** Token of an owner or member of the project that is not an agent. */
  readonly token: string
  readonly projectId: string
  readonly fetch?: typeof fetch
}

const LIST_PAGE = 500

export class IndexClient {
  readonly #base: string
  readonly #token: string
  readonly #fetch: typeof fetch

  constructor(options: IndexClientOptions) {
    // Refuses plain HTTP to another machine: the token would cross the network in clear.
    assertTokenSafeUrl(options.url)
    const url = new URL(options.url)
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error("the Warren URL must be http or https")
    }
    if (!/^[0-9a-f-]{36}$/i.test(options.projectId)) throw new Error("project id must be a UUID")
    this.#base = `${url.origin}/v1/projects/${options.projectId}/repositories`
    this.#token = options.token
    this.#fetch = options.fetch ?? fetch
  }

  async #call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const response = await this.#fetch(`${this.#base}${path}`, {
      method,
      // A redirect could carry the token to another host.
      redirect: "error",
      headers: {
        authorization: `Bearer ${this.#token}`,
        ...(body !== undefined && { "content-type": "application/json" }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    const answer = (await response.json().catch(() => null)) as {
      error?: { code?: unknown; message?: unknown }
    } | null
    if (!response.ok) {
      throw new IndexRequestFailed(
        response.status,
        typeof answer?.error?.code === "string" ? answer.error.code : "unknown",
        typeof answer?.error?.message === "string" ? answer.error.message : "no message",
      )
    }
    if (answer === null) throw new IndexRequestFailed(response.status, "invalid_answer", "not JSON")
    return answer as T
  }

  /** Creates the repository, or returns the one that has the name. */
  async repository(name: string): Promise<{ id: string }> {
    const { repository } = await this.#call<{ repository: { id: string } }>("POST", "", { name })
    return repository
  }

  /** Starts a run, or returns the one that is still building. */
  async start(repositoryId: string, at: { commit?: string; branch?: string }): Promise<Snapshot> {
    const { snapshot } = await this.#call<{ snapshot: Snapshot }>(
      "POST",
      `/${repositoryId}/snapshots`,
      at,
    )
    return snapshot
  }

  /** Every file the index holds for the repository, by path. */
  async files(repositoryId: string, signal: AbortSignal): Promise<Map<string, StoredFile>> {
    const stored = new Map<string, StoredFile>()
    let after: string | null = null
    do {
      signal.throwIfAborted()
      const query = new URLSearchParams({ limit: String(LIST_PAGE) })
      if (after !== null) query.set("after", after)
      const page: { files: StoredFile[]; next: string | null } = await this.#call(
        "GET",
        `/${repositoryId}/files?${query}`,
      )
      for (const file of page.files) stored.set(file.path, file)
      after = page.next
    } while (after !== null)
    return stored
  }

  async batch(
    repositoryId: string,
    snapshotId: string,
    batch: { files: readonly FileInput[]; unchanged: readonly string[] },
  ): Promise<BatchOutcome> {
    const { accepted } = await this.#call<{ accepted: BatchOutcome }>(
      "POST",
      `/${repositoryId}/snapshots/${snapshotId}/batch`,
      batch,
    )
    return accepted
  }

  async complete(repositoryId: string, snapshotId: string): Promise<Snapshot> {
    const { snapshot } = await this.#call<{ snapshot: Snapshot }>(
      "POST",
      `/${repositoryId}/snapshots/${snapshotId}/complete`,
    )
    return snapshot
  }
}
