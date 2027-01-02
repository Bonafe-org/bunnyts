/** The two calls this worker makes to Warren, with the credential of the running task only. */
import { createHash } from "node:crypto"
import { assertTokenSafeUrl, reveal, type TaskContext } from "bunny-warren/worker"

const TIMEOUT_MS = 15_000

export interface TaskView {
  readonly id: string
  readonly state: string
  readonly decidedBy: string | null
}

/** The same text always gives the same id, so asking twice after a crash makes one task. */
export function uuidFor(text: string): string {
  const hex = createHash("sha256").update(text).digest("hex")
  const variant = ((Number.parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16)
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

export class WarrenTasks {
  readonly #base: string

  /** `url` is the worker's own WebSocket address; the API is on the same origin. */
  constructor(url: string) {
    assertTokenSafeUrl(url)
    this.#base = new URL(url).origin.replace(/^ws/, "http")
  }

  async #call(
    ctx: TaskContext,
    path: string,
    body?: unknown,
  ): Promise<{ readonly status: number; readonly task: TaskView | undefined }> {
    const response = await fetch(`${this.#base}/v1/projects/${ctx.task.projectId}/tasks${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { authorization: `Bearer ${reveal(ctx.credential)}` },
      // A redirect could carry the token to another host.
      redirect: "error",
      signal: AbortSignal.any([ctx.signal, AbortSignal.timeout(TIMEOUT_MS)]),
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    const answer = (await response.json().catch(() => null)) as { task?: TaskView } | null
    return { status: response.status, task: answer?.task }
  }

  propose(ctx: TaskContext, task: Readonly<Record<string, unknown>>) {
    return this.#call(ctx, "", task)
  }

  read(ctx: TaskContext, taskId: string) {
    return this.#call(ctx, `/${taskId}`)
  }
}
