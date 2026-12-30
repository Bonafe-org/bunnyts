/** Follows one project and keeps what a view needs, for any UI that can subscribe. */
import type { ProjectReader, WorkerView } from "bunny-warren-watch/api"
import { follow, type Status } from "bunny-warren-watch/feed"
import { apply, EMPTY, type ViewState } from "bunny-warren-watch/state"

export type SessionStatus = Status | { readonly kind: "connecting" }

export interface Snapshot {
  readonly status: SessionStatus
  /** Tasks, attempts, pacing, totals and the event list, built from every event read. */
  readonly view: ViewState
  readonly workers: readonly WorkerView[]
}

export interface SessionOptions {
  readonly client: ProjectReader
  readonly projectId: string
  /** How often to ask for new events once caught up. */
  readonly intervalMs?: number
  readonly workersEveryMs?: number
}

/** What a view shows before anything was read. */
export const INITIAL_SNAPSHOT: Snapshot = {
  status: { kind: "connecting" },
  view: EMPTY,
  workers: [],
}

/**
 * A running view of a project. `subscribe` and `getSnapshot` have the shape React's
 * `useSyncExternalStore` expects; the snapshot object changes only when its content does.
 * State is per instance: two sessions never share anything.
 */
export class Session implements Disposable {
  readonly #options: SessionOptions
  readonly #listeners = new Set<() => void>()
  readonly #abort = new AbortController()
  #snapshot: Snapshot = INITIAL_SNAPSHOT
  #started = false

  constructor(options: SessionOptions) {
    this.#options = options
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  readonly getSnapshot = (): Snapshot => this.#snapshot

  #set(change: Partial<Snapshot>): void {
    if (this.#abort.signal.aborted) return
    this.#snapshot = { ...this.#snapshot, ...change }
    for (const listener of [...this.#listeners]) listener()
  }

  /** Starts reading. Resolves when the session stops or is disposed. Safe to call twice. */
  start(): Promise<void> {
    if (this.#started) return Promise.resolve()
    this.#started = true
    return follow({
      client: this.#options.client,
      projectId: this.#options.projectId,
      ...(this.#options.intervalMs !== undefined && { intervalMs: this.#options.intervalMs }),
      ...(this.#options.workersEveryMs !== undefined && {
        workersEveryMs: this.#options.workersEveryMs,
      }),
      signal: this.#abort.signal,
      onEvents: (events) => this.#set({ view: apply(this.#snapshot.view, events) }),
      onWorkers: (workers) => this.#set({ workers }),
      onStatus: (status) => this.#set({ status }),
    })
  }

  [Symbol.dispose](): void {
    this.#abort.abort()
    this.#listeners.clear()
  }
}
