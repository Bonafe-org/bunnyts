import { describe, expect, test } from "bun:test"
import type { StoredEvent } from "bunny-warren-watch/api"
import { apply, EMPTY } from "bunny-warren-watch/state"
import { contributionsOf } from "../src/contributions.ts"

const ANA = "0198f3a2-7b1c-7d4e-9a10-00000000000a"
const BOT = "0198f3a2-7b1c-7d4e-9a10-00000000000b"
let seq = 0

function ev(
  type: string,
  actor: { id: string; kind: string },
  taskId?: string,
  payload: Record<string, unknown> = {},
): StoredEvent {
  seq++
  return {
    seq: String(seq),
    envelope: {
      id: Bun.randomUUIDv7(),
      type,
      time: new Date(Date.parse("2026-12-30T10:00:00Z") + seq * 1000).toISOString(),
      actor,
      correlationId: "0198f3a2-0000-7000-8000-000000000001",
      context: taskId === undefined ? {} : { taskId },
      payload,
    },
  } as StoredEvent
}

describe("what one actor did", () => {
  const ana = { id: ANA, kind: "human" }
  const bot = { id: BOT, kind: "agent" }
  const view = apply(EMPTY, [
    ev("warren.task.created", bot, "t1", { kind: "build", proposed: true }),
    ev("warren.task.approved", ana, "t1", { note: "ok" }),
    ev("warren.task.created", ana, "t2", { kind: "review" }),
    ev("warren.task.created", bot, "t3", { kind: "build", proposed: true }),
    ev("warren.task.rejected", ana, "t3", {}),
    ev("warren.task.cancel_requested", ana, "t2", {}),
    // An agent naming a person in a payload adds nothing to that person's count.
    ev("custom.note", bot, undefined, { actor: ANA, by: ANA }),
    ev("warren.intervention.message", ana, undefined, {
      to: { kind: "project" },
      text: "stop after this file",
    }),
  ])

  test("counts by the actor of each event, once each", () => {
    const done = contributionsOf(view, ANA)
    expect(done).toMatchObject({
      tasksCreated: 1,
      approved: 1,
      rejected: 1,
      cancellations: 1,
      messages: 1,
      events: 5,
    })
    // Newest first; an event in both the feed and a task's timeline appears once.
    expect(done.recent.map((l) => l.type)).toEqual([
      "warren.intervention.message",
      "warren.task.cancel_requested",
      "warren.task.rejected",
      "warren.task.created",
      "warren.task.approved",
    ])
    expect(contributionsOf(view, BOT)).toMatchObject({ tasksCreated: 2, events: 3 })
  })

  test("someone who did nothing has nothing, and the list is bounded", () => {
    expect(contributionsOf(view, "nobody")).toMatchObject({ events: 0, recent: [] })
    expect(contributionsOf(view, ANA, 2).recent).toHaveLength(2)
    expect(contributionsOf(view, ANA, 2).events).toBe(5)
  })
})
