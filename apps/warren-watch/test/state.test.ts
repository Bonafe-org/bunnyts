import { describe, expect, test } from "bun:test"
import type { StoredEvent } from "../src/client.ts"
import {
  apply,
  detailLines,
  EMPTY,
  FEED_LIMIT,
  money,
  printable,
  taskCounts,
  visibleTasks,
} from "../src/state.ts"

const TASK = "0198f3a2-7b1c-7d4e-9a10-3c5e7f9b1d2f"
const WORKER = "0198f3a2-7b1c-7d4e-9a10-aaaaaaaaaaaa"
let seq = 0
let clock = Date.parse("2026-12-27T10:00:00Z")

function ev(
  type: string,
  payload: Record<string, unknown> = {},
  context: Record<string, string> = { taskId: TASK },
): StoredEvent {
  clock += 1000
  return {
    seq: String(++seq),
    envelope: {
      id: Bun.randomUUIDv7(),
      type,
      time: new Date(clock).toISOString(),
      actor: { id: WORKER, kind: "worker" },
      correlationId: "0198f3a2-0000-7000-8000-000000000001",
      context,
      payload,
    },
  }
}
const lease = (n: number) => ({ taskId: TASK, workerId: WORKER, leaseId: `lease-${n}-abcdef` })

describe("task state from events", () => {
  test("follows a task through two attempts and keeps the history of each", () => {
    const s = apply(EMPTY, [
      ev("warren.task.created", { kind: "build" }),
      ev("warren.task.leased", { attempt: 1 }, lease(1)),
      ev("warren.task.started", { attempt: 1 }, lease(1)),
      ev("warren.task.progress", { attempt: 1, percent: 40, message: "compiling" }, lease(1)),
      ev("warren.task.lease_expired", { attempt: 1 }, lease(1)),
      ev("warren.task.requeued", { attempt: 1, reason: "expired" }, lease(1)),
      ev("warren.task.leased", { attempt: 2 }, lease(2)),
      ev("warren.task.started", { attempt: 2 }, lease(2)),
      ev("warren.task.progress", { attempt: 2, percent: 90 }, lease(2)),
      ev("warren.task.succeeded", { attempt: 2 }, lease(2)),
    ])
    const t = s.tasks.get(TASK)!
    expect(t).toMatchObject({ kind: "build", state: "succeeded", attempt: 2, percent: 100 })
    expect(t.createdBy).toBe("worker aaaaaa")
    expect(t.attempts.map((a) => [a.number, a.outcome, a.detail, a.progressUpdates])).toEqual([
      [1, "lease_expired", "requeued (expired)", 1],
      [2, "succeeded", null, 1],
    ])
    expect(t.attempts[0]).toMatchObject({ workerId: WORKER, leaseId: "lease-1-abcdef" })
    expect(t.attempts[0]!.startedAt).not.toBeNull()
    expect(t.attempts[0]!.endedAt).not.toBeNull()
    expect(t.timeline).toHaveLength(10)
    expect(taskCounts(s).succeeded).toBe(1)
  })

  test("keeps who created a task, the session it came from and the worker's session", () => {
    const state = apply(EMPTY, [
      ev("warren.task.created", {
        kind: "build",
        session: { tool: "claude-code", id: "sess-\u001b[31m01", label: "Fix the test" },
      }),
      ev("warren.task.leased", { attempt: 1, sessionId: "conn-77" }, lease(1)),
    ])
    const task = state.tasks.get(TASK)!
    expect(task.createdById).toBe(WORKER)
    // Escape characters in a session would recolour a terminal: each becomes a space.
    expect(task.session).toEqual({ tool: "claude-code", id: "sess- [31m01", label: "Fix the test" })
    expect(task.attempts[0]!.sessionId).toBe("conn-77")

    const plain = apply(EMPTY, [
      ev("warren.task.created", { kind: "build", session: "not an object" }),
      ev("warren.task.leased", { attempt: 1 }, lease(1)),
    ]).tasks.get(TASK)!
    expect(plain.session).toBeNull()
    expect(plain.attempts[0]!.sessionId).toBeNull()
  })

  test("a failure keeps its message; cancellation shows who asked", () => {
    const failed = apply(EMPTY, [
      ev("warren.task.created", { kind: "x" }),
      ev("warren.task.leased", { attempt: 1 }, lease(1)),
      ev("warren.task.failed", { attempt: 1, error: "exit code 2" }, lease(1)),
    ]).tasks.get(TASK)!
    expect(failed).toMatchObject({ state: "failed", error: "exit code 2" })
    expect(failed.attempts[0]).toMatchObject({ outcome: "failed", detail: "exit code 2" })

    const cancelled = apply(EMPTY, [
      ev("warren.task.created", { kind: "x" }),
      ev("warren.task.leased", { attempt: 1 }, lease(1)),
      ev("warren.task.cancel_requested", { reason: "task_budget_exhausted" }),
      ev("warren.task.cancelled", { by: "worker" }, lease(1)),
    ]).tasks.get(TASK)!
    expect(cancelled).toMatchObject({ state: "cancelled", cancelRequested: true })
    expect(cancelled.attempts[0]).toMatchObject({ outcome: "cancelled", detail: "worker" })
  })

  test("applying the same page twice changes nothing", () => {
    const page = [
      ev("warren.task.created", { kind: "x" }),
      ev("warren.task.leased", { attempt: 1 }, lease(1)),
    ]
    const once = apply(EMPTY, page)
    const twice = apply(once, page)
    expect(twice).toBe(once)
    expect(twice.totals.events).toBe(2)
  })

  test("unfinished tasks are listed first", () => {
    const other = "0198f3a2-7b1c-7d4e-9a10-bbbbbbbbbbbb"
    const s = apply(EMPTY, [
      ev("warren.task.created", { kind: "done" }),
      ev("warren.task.leased", { attempt: 1 }, lease(1)),
      ev("warren.task.succeeded", { attempt: 1 }, lease(1)),
      ev("warren.task.created", { kind: "waiting" }, { taskId: other }),
    ])
    expect(visibleTasks(s, 10).map((t) => t.kind)).toEqual(["waiting", "done"])
    expect(visibleTasks(s, 1)).toHaveLength(1)
  })
})

describe("usage totals", () => {
  const usage = (id: string, input: number, output: number, cost: string | null) => ({
    id,
    model: "m-1",
    taskId: TASK,
    inputTokens: input,
    outputTokens: output,
    cacheReadTokens: 5,
    cacheWriteTokens: 0,
    estimatedCostMicros: cost,
    currency: cost === null ? null : "USD",
  })

  test("adds calls, tokens and estimated cost, on the project and on the attempt", () => {
    const s = apply(EMPTY, [
      ev("warren.task.created", { kind: "agent" }),
      ev("warren.task.leased", { attempt: 1 }, lease(1)),
      ev("warren.usage.recorded", usage("u1", 100, 20, "1500000")),
      ev("warren.usage.recorded", usage("u2", 50, 10, null)),
    ])
    expect(s.totals).toMatchObject({
      modelCalls: 2,
      inputTokens: 150,
      outputTokens: 30,
      cachedTokens: 10,
    })
    expect(s.totals.costMicros).toEqual({ USD: 1_500_000n })
    const t = s.tasks.get(TASK)!
    expect([t.inputTokens, t.outputTokens]).toEqual([150, 30])
    expect(t.attempts[0]).toMatchObject({ inputTokens: 150, outputTokens: 30 })
    expect(t.timeline.map((l) => l.topic)).toEqual(["task", "task", "usage", "usage"])
  })

  test("a revised record replaces its earlier numbers instead of adding to them", () => {
    const s = apply(EMPTY, [
      ev("warren.usage.recorded", usage("u1", 100, 20, "1000000")),
      ev("warren.usage.revised", usage("u1", 120, 25, "1300000")),
    ])
    expect(s.totals).toMatchObject({ modelCalls: 1, inputTokens: 120, outputTokens: 25 })
    expect(s.totals.costMicros).toEqual({ USD: 1_300_000n })
  })

  test("money is shown from millionths without floating point", () => {
    expect(money(1_234_567n, "USD")).toBe("1.2345 USD")
    expect(money(90_071_992_547_409_930_000n, "USD")).toBe("90071992547409.9300 USD")
    expect(money(-500_000n, "")).toBe("-0.5000")
  })
})

describe("tasks proposed by agents", () => {
  test("wait for a decision, and record who made it", () => {
    const proposed = apply(EMPTY, [ev("warren.task.created", { kind: "deploy", proposed: true })])
    const t = proposed.tasks.get(TASK)!
    expect(t).toMatchObject({ state: "proposed", decision: null })
    expect(proposed.feed[0]).toMatchObject({
      tone: "warn",
      text: "task 9b1d2f proposed (deploy), waiting for a person to approve",
    })
    expect(taskCounts(proposed).proposed).toBe(1)
    // Something waiting for a person is listed before running work.
    const busy = "0198f3a2-7b1c-7d4e-9a10-cccccccccccc"
    const mixed = apply(proposed, [
      ev("warren.task.created", { kind: "build" }, { taskId: busy }),
      ev("warren.task.leased", { attempt: 1 }, { taskId: busy, workerId: WORKER, leaseId: "l" }),
    ])
    expect(visibleTasks(mixed, 5).map((x) => x.kind)).toEqual(["deploy", "build"])

    const approved = apply(proposed, [ev("warren.task.approved", { note: "ok to run" })])
    expect(approved.tasks.get(TASK)).toMatchObject({
      state: "queued",
      decision: { verdict: "approved", by: "worker aaaaaa", note: "ok to run" },
    })
    expect(approved.feed[1]).toMatchObject({
      tone: "good",
      text: "task 9b1d2f approved: ok to run",
    })

    const rejected = apply(proposed, [ev("warren.task.rejected", { note: null })])
    expect(rejected.tasks.get(TASK)).toMatchObject({
      state: "rejected",
      decision: { verdict: "rejected", note: null },
    })
    expect(rejected.feed[1]).toMatchObject({ tone: "bad", text: "task 9b1d2f rejected" })
    expect(taskCounts(rejected)).toMatchObject({ proposed: 0, rejected: 1 })
  })
})

describe("worker connections and pacing", () => {
  test("the last connection event of each worker is kept", () => {
    const ctx = { workerId: WORKER }
    const up = apply(EMPTY, [
      ev(
        "warren.worker.connected",
        { sessionId: "s1", labels: ["linux", "gpu"], slots: 2, replacedSessionId: null },
        ctx,
      ),
    ])
    expect(up.connections.get(WORKER)).toMatchObject({
      online: true,
      sessionId: "s1",
      reason: null,
    })
    expect(up.feed[0]).toMatchObject({
      topic: "worker",
      tone: "good",
      text: "worker aaaaaa connected, 2 slots, linux,gpu",
    })
    const down = apply(up, [
      ev("warren.worker.disconnected", { sessionId: "s1", reason: "connection lost" }, ctx),
    ])
    expect(down.connections.get(WORKER)).toMatchObject({ online: false, reason: "connection lost" })
    expect(down.feed[1]!.text).toBe("worker aaaaaa disconnected: connection lost")
    const again = apply(down, [
      ev(
        "warren.worker.connected",
        { sessionId: "s2", labels: [], slots: 1, replacedSessionId: "s1" },
        ctx,
      ),
    ])
    expect(again.feed[2]!.text).toBe(
      "worker aaaaaa connected, 1 slots (replaced its earlier connection)",
    )
  })

  test("pacing decisions are counted, described and attached to the attempt that asked", () => {
    const call = {
      admissionId: "0198f3a2-0000-7000-8000-00000000c0de",
      provider: "acme",
      model: "m-1",
      priority: "normal",
      estimatedInputTokens: 100,
      estimatedOutputTokens: 20,
    }
    const s = apply(EMPTY, [
      ev("warren.task.created", { kind: "agent" }),
      ev("warren.task.leased", { attempt: 1 }, lease(1)),
      ev(
        "warren.admission.deferred",
        { ...call, reason: "requests_per_minute", retryAfterMs: 1500 },
        lease(1),
      ),
      ev(
        "warren.admission.deferred",
        { ...call, reason: "provider_cooldown", retryAfterMs: 400 },
        lease(1),
      ),
      ev("warren.admission.admitted", { ...call, limited: true }, lease(1)),
      ev(
        "warren.admission.finished",
        { ...call, outcome: "rate_limited", inputTokens: 90, outputTokens: 0, cooldownMs: 4000 },
        lease(1),
      ),
      ev("warren.admission.admitted", { ...call, limited: false }, {}),
    ])
    expect(s.totals).toMatchObject({ pacingAdmitted: 2, pacingWaits: 2 })
    const t = s.tasks.get(TASK)!
    expect(t.attempts[0]!.pacingWaits).toBe(2)
    expect(t.timeline).toHaveLength(6)
    expect(s.feed.slice(2).map((l) => [l.topic, l.tone, l.text])).toEqual([
      [
        "pacing",
        "warn",
        "task 9b1d2f model call 00c0de must wait 1.5 s (requests_per_minute): acme/m-1, normal, about 100 in / 20 out",
      ],
      [
        "pacing",
        "warn",
        "task 9b1d2f model call 00c0de must wait 0.4 s (provider_cooldown): acme/m-1, normal, about 100 in / 20 out",
      ],
      [
        "pacing",
        "dim",
        "task 9b1d2f model call 00c0de may go: acme/m-1, normal, about 100 in / 20 out",
      ],
      [
        "pacing",
        "bad",
        "task 9b1d2f model call 00c0de ended rate limited: acme/m-1, 90 in, 0 out, provider paused 4.0 s",
      ],
      [
        "pacing",
        "dim",
        "model call 00c0de may go: acme/m-1, normal, about 100 in / 20 out (no limits known)",
      ],
    ])
  })
})

describe("the feed", () => {
  test("every event keeps its whole envelope", () => {
    const e = ev("build.finished", { ok: true, nested: { n: 1 } }, { commit: "abc" })
    const s = apply(EMPTY, [e])
    const l = s.feed[0]!
    expect(l.envelope).toEqual(e.envelope)
    expect(l).toMatchObject({ topic: "other", actor: "worker aaaaaa", taskId: null })
    const detail = detailLines(l).join("\n")
    expect(JSON.parse(detail)).toEqual({ seq: e.seq, ...e.envelope })
  })

  test("is bounded, while task state survives", () => {
    const many = [ev("warren.task.created", { kind: "x" })]
    for (let i = 0; i < FEED_LIMIT + 50; i++) many.push(ev("custom.tick", { i }, {}))
    const s = apply(EMPTY, many)
    expect(s.feed).toHaveLength(FEED_LIMIT)
    expect(s.totals.events).toBe(FEED_LIMIT + 51)
    expect(s.tasks.get(TASK)?.kind).toBe("x")
  })

  test("event text cannot send control sequences to the terminal", () => {
    const attack = "\u001b[2J\u001b[31mowned\u0007\r\n\u009b0m"
    const s = apply(EMPTY, [
      ev("warren.task.created", { kind: attack }),
      ev("warren.task.leased", { attempt: 1 }, lease(1)),
      ev("warren.task.progress", { attempt: 1, message: attack }, lease(1)),
      ev("warren.task.failed", { attempt: 1, error: attack }, lease(1)),
    ])
    const t = s.tasks.get(TASK)!
    const shown = [
      ...s.feed.flatMap((l) => [l.text, l.type, l.actor, ...detailLines(l)]),
      t.kind,
      t.message ?? "",
      t.error ?? "",
      ...t.attempts.map((a) => a.detail ?? ""),
    ].join("|")
    // Control characters are what this looks for.
    // oxlint-disable-next-line no-control-regex -- asserts no control character is shown
    expect(shown).not.toMatch(/[\u0000-\u001f\u007f-\u009f]/)
    expect(printable("a\u001b[0mb")).toBe("a [0mb")
  })

  describe("a person stepping in", () => {
    const person = (e: StoredEvent): StoredEvent => ({
      ...e,
      envelope: {
        ...e.envelope,
        actor: { id: "0198f3a2-1111-7000-8000-0000000000aa", kind: "human" },
      },
    })

    test("a message is shown with who it is for, and marked", () => {
      const state = apply(EMPTY, [
        person(
          ev("warren.intervention.message", { to: { kind: "project" }, text: "stop here" }, {}),
        ),
        person(
          ev("warren.intervention.message", {
            to: { kind: "task", taskId: TASK },
            text: "skip e2e",
          }),
        ),
      ])
      expect(state.feed.map((l) => [l.topic, l.byPerson, l.text])).toEqual([
        ["person", true, "message to everyone: stop here"],
        ["person", true, `message to task ${TASK.slice(-6)}: skip e2e`],
      ])
      expect(state.feed[1]!.taskId).toBe(TASK)
    })

    test("message text cannot move the cursor", () => {
      const state = apply(EMPTY, [
        person(
          ev(
            "warren.intervention.message",
            { to: { kind: "project" }, text: "a\u001b[2Jb\nc" },
            {},
          ),
        ),
      ])
      expect(state.feed[0]!.text).toBe("message to everyone: a [2Jb c")
    })

    test("decisions are marked; a cancellation only when a person asked for it", () => {
      const state = apply(EMPTY, [
        ev("warren.task.created", { kind: "echo", proposed: true }),
        person(ev("warren.task.approved", { note: null })),
        ev("warren.task.cancel_requested", { reason: "task_budget_exhausted" }),
        person(ev("warren.task.cancel_requested", {})),
        ev("warren.task.progress", { attempt: 1, message: "x", percent: 1 }),
      ])
      expect(state.feed.map((l) => l.byPerson)).toEqual([false, true, false, true, false])
    })
  })
})
