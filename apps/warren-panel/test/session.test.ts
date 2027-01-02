// The session: what a view sees as events arrive, and that stopping really stops.
import { describe, expect, test } from "bun:test"
import { ApiError, type ProjectReader, type StoredEvent } from "bunny-warren-watch/api"
import { Session } from "../src/session.ts"

const PROJECT = "0198f3a2-7b1c-7d4e-9a10-3c5e7f9b1d2f"
const TASK = "0198f3a2-7b1c-7d4e-9a10-3c5e7f9b1d30"

function event(seq: number, type: string, payload: Record<string, unknown> = {}): StoredEvent {
  return {
    seq: String(seq),
    envelope: {
      id: Bun.randomUUIDv7(),
      type,
      time: new Date(1_800_000_000_000 + seq * 1000).toISOString(),
      actor: { id: "0198f3a2-1111-7000-8000-0000000000aa", kind: "human" },
      context: { taskId: TASK },
      payload,
    },
  }
}

/** A Warren that has `log` and gives it out a page at a time. */
function reader(
  log: StoredEvent[],
  fail?: () => ApiError | null,
): ProjectReader & { calls: number } {
  const r = {
    calls: 0,
    async events(_project: string, after: string, limit: number) {
      r.calls++
      const refused = fail?.()
      if (refused) throw refused
      const events = log.filter((e) => Number(e.seq) > Number(after)).slice(0, limit)
      return { events, next: events.at(-1)?.seq ?? after }
    },
    async workers() {
      return [
        {
          id: "w",
          name: "w",
          status: "online" as const,
          labels: [],
          slots: 2,
          activeLeases: 0,
          lastSeenAt: null,
        },
      ]
    },
  }
  return r
}

async function until(check: () => boolean, ms = 2000): Promise<void> {
  const deadline = Date.now() + ms
  while (!check()) {
    if (Date.now() > deadline) throw new Error("condition not met in time")
    await Bun.sleep(5)
  }
}

describe("session", () => {
  test("reads history, goes live, and picks up what arrives later", async () => {
    const log = [event(1, "warren.task.created", { kind: "echo", proposed: true })]
    using session = new Session({ client: reader(log), projectId: PROJECT, intervalMs: 10 })
    expect(session.getSnapshot().status).toEqual({ kind: "connecting" })
    let notified = 0
    session.subscribe(() => notified++)
    void session.start()

    await until(() => session.getSnapshot().status.kind === "live")
    expect(session.getSnapshot().view.tasks.get(TASK)?.state).toBe("proposed")
    expect(session.getSnapshot().workers).toHaveLength(1)

    log.push(event(2, "warren.task.approved", { note: null }))
    await until(() => session.getSnapshot().view.tasks.get(TASK)?.state === "queued")
    expect(session.getSnapshot().view.feed.at(-1)?.byPerson).toBe(true)
    expect(notified).toBeGreaterThan(1)
  })

  test("the snapshot is the same object until something changes", async () => {
    using session = new Session({ client: reader([]), projectId: PROJECT, intervalMs: 10 })
    void session.start()
    await until(() => session.getSnapshot().status.kind === "live")
    const before = session.getSnapshot()
    await Bun.sleep(40)
    expect(session.getSnapshot().view).toBe(before.view)
  })

  test("a refused token stops it; nothing more is asked", async () => {
    const client = reader([], () => new ApiError(401, "unauthorized", undefined))
    using session = new Session({ client, projectId: PROJECT, intervalMs: 5 })
    await session.start()
    expect(session.getSnapshot().status).toEqual({
      kind: "stopped",
      reason: "the token was refused",
    })
    const calls = client.calls
    await Bun.sleep(40)
    expect(client.calls).toBe(calls)
  })

  test("disposing stops the requests and the notifications", async () => {
    const client = reader([event(1, "warren.task.created", { kind: "echo" })])
    const session = new Session({ client, projectId: PROJECT, intervalMs: 5 })
    let notified = 0
    session.subscribe(() => notified++)
    const done = session.start()
    await until(() => session.getSnapshot().status.kind === "live")
    session[Symbol.dispose]()
    await done
    const calls = client.calls
    const seen = notified
    await Bun.sleep(40)
    expect(client.calls).toBe(calls)
    expect(notified).toBe(seen)
  })

  test("two sessions share nothing", async () => {
    using a = new Session({
      client: reader([event(1, "warren.task.created", { kind: "echo" })]),
      projectId: PROJECT,
      intervalMs: 10,
    })
    using b = new Session({ client: reader([]), projectId: PROJECT, intervalMs: 10 })
    void a.start()
    void b.start()
    await until(
      () => a.getSnapshot().status.kind === "live" && b.getSnapshot().status.kind === "live",
    )
    expect(a.getSnapshot().view.tasks.size).toBe(1)
    expect(b.getSnapshot().view.tasks.size).toBe(0)
  })
})
