/** A project with a bit of everything, built from events as the server would send them. */
import type { StoredEvent, WorkerView } from "../src/client.ts"
import { apply, EMPTY, type ViewState } from "../src/state.ts"
import type { Snapshot } from "../src/ui.tsx"

const id = (n: number): string => `0198f3a2-7b1c-7d4e-9a10-${String(n).padStart(12, "0")}`
export const WORKERS: WorkerView[] = [
  {
    id: id(901),
    name: "build-box-1",
    status: "online",
    labels: ["linux", "gpu"],
    slots: 4,
    activeLeases: 2,
    lastSeenAt: "2026-12-27T10:05:00Z",
  },
  {
    id: id(902),
    name: "mac-mini-with-a-very-long-name",
    status: "online",
    labels: ["macos"],
    slots: 2,
    activeLeases: 2,
    lastSeenAt: "2026-12-27T10:05:00Z",
  },
  {
    id: id(903),
    name: "old-runner",
    status: "offline",
    labels: [],
    slots: 1,
    activeLeases: 0,
    lastSeenAt: "2026-12-27T09:00:00Z",
  },
]

export interface Fixture {
  readonly snap: Snapshot
  readonly view: ViewState
  readonly taskIds: readonly string[]
}

/** `tasks` tasks in every state, with `extraEvents` more lines in the feed. */
export function fixture(tasks = 8, extraEvents = 0): Fixture {
  let seq = 0
  let clock = Date.parse("2026-12-27T10:00:00Z")
  const events: StoredEvent[] = []
  const ev = (
    type: string,
    actor: { id: string; kind: string },
    context: Record<string, string>,
    payload: Record<string, unknown> = {},
  ): void => {
    clock += 1000
    events.push({
      seq: String(++seq),
      envelope: {
        id: id(10_000 + seq),
        type,
        time: new Date(clock).toISOString(),
        actor,
        correlationId: id(777),
        context,
        payload,
      },
    })
  }
  const human = { id: id(1), kind: "human" }
  const agent = { id: id(2), kind: "agent" }
  const taskIds: string[] = []
  for (const w of WORKERS.slice(0, 2)) {
    ev(
      "warren.worker.connected",
      { id: w.id, kind: "worker" },
      { workerId: w.id },
      {
        sessionId: id(500),
        labels: w.labels,
        slots: w.slots,
      },
    )
  }
  for (let i = 0; i < tasks; i++) {
    const task = id(100 + i)
    taskIds.push(task)
    const w = WORKERS[i % 2]!
    const worker = { id: w.id, kind: "worker" }
    const ctx = { taskId: task, workerId: w.id, leaseId: `lease-${i}-abcdef` }
    const shape = i % 8
    ev(
      "warren.task.created",
      shape === 0 ? agent : human,
      { taskId: task },
      {
        kind: ["deploy", "build", "index-documents", "test", "lint", "build", "report", "sync"][
          shape
        ],
        proposed: shape === 0,
      },
    )
    if (shape === 0 || shape === 4) continue // proposed, queued
    ev("warren.task.leased", worker, ctx, { attempt: 1 })
    if (shape === 5) continue // assigned
    ev("warren.task.started", worker, ctx, { attempt: 1 })
    if (shape === 1)
      ev("warren.task.progress", worker, ctx, {
        attempt: 1,
        percent: 45,
        message: "compiling module 12 of 30",
      })
    if (shape === 2) ev("warren.task.progress", worker, ctx, { attempt: 1, message: "reading" })
    if (shape === 3) ev("warren.task.succeeded", worker, ctx, { attempt: 1 })
    if (shape === 6) {
      ev("warren.task.progress", worker, ctx, { attempt: 1, percent: 30 })
      ev("warren.task.failed", worker, ctx, {
        attempt: 1,
        error: "exit code 2: the report template is missing",
      })
    }
    if (shape === 7) ev("warren.task.cancelled", worker, ctx, { attempt: 1 })
  }
  for (let i = 0; i < extraEvents; i++) {
    ev("example.note", human, {}, { text: `note ${i}` })
  }
  const view = apply(EMPTY, events)
  return { view, taskIds, snap: { view, workers: WORKERS, status: { kind: "live" } } }
}
