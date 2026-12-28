import { ApiError, type StoredEvent, type WarrenClient, type WorkerView } from "./client.ts"

export type Status =
  | { readonly kind: "catching_up"; readonly events: number }
  | { readonly kind: "live" }
  | { readonly kind: "retrying"; readonly reason: string; readonly inSeconds: number }
  | { readonly kind: "stopped"; readonly reason: string }

export interface FollowOptions {
  readonly client: WarrenClient
  readonly projectId: string
  /** How often to ask for new events once caught up. */
  readonly intervalMs?: number
  readonly workersEveryMs?: number
  readonly pageSize?: number
  readonly signal: AbortSignal
  readonly onEvents: (events: StoredEvent[]) => void
  readonly onWorkers: (workers: WorkerView[]) => void
  readonly onStatus: (status: Status) => void
}

const MAX_BACKOFF_MS = 10_000

function reasonOf(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return "the token was refused"
    if (err.status === 403) return "this token has no access to the project"
    if (err.status === 404) return "no such project"
    if (err.status === 429) return "Warren asked for fewer requests"
    return `Warren answered ${err.status}`
  }
  return "cannot reach Warren"
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve()
    const timer = setTimeout(done, ms)
    function done(): void {
      clearTimeout(timer)
      signal.removeEventListener("abort", done)
      resolve()
    }
    signal.addEventListener("abort", done)
  })
}

/**
 * Reads the project's event log from the beginning, then keeps asking for what is new.
 * History is needed to know the state of tasks that started before the viewer did.
 * It reconnects by itself; only a refusal that cannot change (bad token, no access)
 * stops it. Resolves when stopped or aborted.
 */
export async function follow(o: FollowOptions): Promise<void> {
  const interval = o.intervalMs ?? 1000
  const pageSize = o.pageSize ?? 500
  let after = "0"
  let seen = 0
  let live = false
  let failures = 0
  let workersAt = 0

  while (!o.signal.aborted) {
    try {
      if (Date.now() - workersAt >= (o.workersEveryMs ?? 3000)) {
        o.onWorkers(await o.client.workers(o.projectId, o.signal))
        workersAt = Date.now()
      }
      const page = await o.client.events(o.projectId, after, pageSize, o.signal)
      failures = 0
      if (page.events.length > 0) {
        after = page.next
        seen += page.events.length
        o.onEvents(page.events)
      }
      const full = page.events.length >= pageSize
      if (full && !live) o.onStatus({ kind: "catching_up", events: seen })
      if (!full) {
        if (!live) o.onStatus({ kind: "live" })
        live = true
        await sleep(interval, o.signal)
      }
    } catch (err) {
      if (o.signal.aborted) return
      if (err instanceof ApiError && err.permanent) {
        o.onStatus({ kind: "stopped", reason: reasonOf(err) })
        return
      }
      const wait =
        err instanceof ApiError && err.retryAfterSeconds !== undefined
          ? err.retryAfterSeconds * 1000
          : Math.min(interval * 2 ** failures++, MAX_BACKOFF_MS)
      live = false
      o.onStatus({ kind: "retrying", reason: reasonOf(err), inSeconds: Math.ceil(wait / 1000) })
      await sleep(wait, o.signal)
    }
  }
}
