import type { Envelope, StoredEvent } from "./api.ts"

export type TaskState =
  "proposed" | "queued" | "leased" | "running" | "succeeded" | "failed" | "cancelled" | "rejected"

/** A person's answer to a task an agent proposed. */
export interface TaskDecision {
  readonly verdict: "approved" | "rejected"
  readonly by: string
  readonly at: string
  readonly note: string | null
}

export type AttemptOutcome =
  | "assigned"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "requeued"
  | "lease_expired"
  | "lease_released"

/** One lease of a task: who got it, when, and how it ended. */
export interface AttemptView {
  readonly number: number
  readonly workerId: string | null
  readonly leaseId: string | null
  /** The worker connection that held the lease. */
  readonly sessionId: string | null
  readonly leasedAt: string | null
  readonly startedAt: string | null
  readonly endedAt: string | null
  readonly outcome: AttemptOutcome
  /** Error message, requeue reason or who cancelled. */
  readonly detail: string | null
  readonly progressUpdates: number
  readonly inputTokens: number
  readonly outputTokens: number
  /** Times a model call of this attempt was told to wait. */
  readonly pacingWaits: number
}

export interface TaskSession {
  readonly tool: string
  readonly id: string
  readonly label: string | null
}

/** Reads a session out of an event, bounded and printable, or nothing. */
function sessionOf(value: unknown): TaskSession | null {
  if (typeof value !== "object" || value === null) return null
  const { tool, id, label } = value as Record<string, unknown>
  const toolText = str(tool)
  const idText = str(id)
  if (toolText === null || idText === null) return null
  return {
    tool: printable(toolText, 64),
    id: printable(idText, 128),
    label: printableOrNull(str(label)),
  }
}

/** Events kept per task for its timeline. */
export const TASK_TIMELINE_LIMIT = 300

export interface TaskView {
  readonly id: string
  readonly kind: string
  readonly state: TaskState
  readonly attempt: number
  readonly workerId: string | null
  readonly percent: number | null
  readonly message: string | null
  readonly error: string | null
  readonly cancelRequested: boolean
  readonly updatedAt: string
  readonly inputTokens: number
  readonly outputTokens: number
  readonly createdAt: string | null
  readonly createdBy: string | null
  /** The whole id of the actor that created it, to look the member up. */
  readonly createdById: string | null
  /** The tool and session the creator said the task came from. A claim, not a fact. */
  readonly session: TaskSession | null
  readonly correlationId: string | null
  readonly attempts: readonly AttemptView[]
  readonly decision: TaskDecision | null
  /** Every event about this task, oldest first (the most recent ones if there are many). */
  readonly timeline: readonly FeedLine[]
}

export type Tone = "info" | "good" | "bad" | "warn" | "dim"
export type Topic =
  "task" | "worker" | "pacing" | "usage" | "budget" | "knowledge" | "person" | "other"

export interface FeedLine {
  readonly seq: string
  readonly time: string
  readonly type: string
  readonly topic: Topic
  readonly tone: Tone
  readonly text: string
  /** Who caused it: `worker 3fa9c1`. */
  readonly actor: string
  readonly taskId: string | null
  /** A person stepped in: a message, a decision on a proposed task, or a cancellation. */
  readonly byPerson: boolean
  /** The whole event as Warren stored it. */
  readonly envelope: Envelope
}

export interface Totals {
  readonly events: number
  readonly modelCalls: number
  readonly inputTokens: number
  readonly outputTokens: number
  readonly cachedTokens: number
  /** Estimated cost in millionths, per currency. Never a bill. */
  readonly costMicros: Readonly<Record<string, bigint>>
  readonly reservationsDenied: number
  /** Model calls told to go, and times one was told to wait. */
  readonly pacingAdmitted: number
  readonly pacingWaits: number
}

/** The last connection event of a worker. */
export interface Connection {
  readonly online: boolean
  readonly at: string
  readonly sessionId: string | null
  /** Why it left, when it has. */
  readonly reason: string | null
}

export interface ViewState {
  readonly lastSeq: string
  readonly tasks: ReadonlyMap<string, TaskView>
  readonly feed: readonly FeedLine[]
  readonly totals: Totals
  readonly connections: ReadonlyMap<string, Connection>
  /** What each usage record contributed, so a revision replaces it instead of adding. */
  readonly usage: ReadonlyMap<string, Usage>
}

interface Usage {
  readonly input: number
  readonly output: number
  readonly cached: number
  readonly cost: bigint | null
  readonly currency: string | null
  readonly taskId: string | null
}

/** Feed lines kept in memory. Older ones are dropped; the tables keep their state. */
export const FEED_LIMIT = 500

export const EMPTY: ViewState = {
  lastSeq: "0",
  tasks: new Map(),
  feed: [],
  totals: {
    events: 0,
    modelCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    cachedTokens: 0,
    costMicros: {},
    reservationsDenied: 0,
    pacingAdmitted: 0,
    pacingWaits: 0,
  },
  connections: new Map(),
  usage: new Map(),
}

const printableOrNull = (v: string | null): string | null => (v === null ? null : printable(v, 80))
const short = (id: unknown): string => (typeof id === "string" ? id.slice(-6) : "?")
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0)
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null)
const obj = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {}

/** Control and escape characters would let event text move the cursor or recolour the screen. */
export function printable(text: string, max = 200): string {
  // oxlint-disable-next-line no-control-regex -- control characters are what is being removed
  const clean = text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ")
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean
}

function topicOf(type: string): Topic {
  if (type.startsWith("warren.task.")) return "task"
  if (type.startsWith("warren.intervention.")) return "person"
  if (type.startsWith("warren.worker.")) return "worker"
  if (type.startsWith("warren.admission.")) return "pacing"
  if (type.startsWith("warren.usage.")) return "usage"
  if (type.startsWith("warren.budget.") || type.startsWith("warren.reservation.")) return "budget"
  if (type.startsWith("warren.knowledge.") || type.startsWith("warren.experiment.")) {
    return "knowledge"
  }
  return "other"
}

/** Decisions are a person's by rule (ADR 0017); a cancellation only when a person asked. */
function isByPerson(type: string, actorKind: string): boolean {
  if (type.startsWith("warren.intervention.")) return true
  if (type === "warren.task.approved" || type === "warren.task.rejected") return true
  return (
    actorKind === "human" &&
    (type === "warren.task.cancel_requested" || type === "warren.task.cancelled")
  )
}

function recipient(to: Record<string, unknown>): string {
  if (to["kind"] === "actor") return `member ${short(str(to["actorId"]) ?? undefined)}`
  if (to["kind"] === "task") return `task ${short(str(to["taskId"]) ?? undefined)}`
  return "everyone"
}

const call = (payload: Record<string, unknown>): string =>
  `${str(payload["provider"]) ?? "?"}/${str(payload["model"]) ?? "?"}, ${str(payload["priority"]) ?? "?"}, ` +
  `about ${num(payload["estimatedInputTokens"])} in / ${num(payload["estimatedOutputTokens"])} out`

function line(e: StoredEvent): FeedLine {
  const { type, payload, context, actor } = e.envelope
  const task = context?.["taskId"]
  const t = task === undefined ? "" : `task ${short(task)} `
  let tone: Tone = "info"
  let text: string
  switch (type) {
    case "warren.task.created":
      if (payload["proposed"] === true) {
        text = `${t}proposed (${str(payload["kind"]) ?? "?"}), waiting for a person to approve`
        tone = "warn"
      } else text = `${t}created (${str(payload["kind"]) ?? "?"})`
      break
    case "warren.task.approved":
    case "warren.task.rejected": {
      const note = str(payload["note"])
      text = `${t}${type.endsWith("approved") ? "approved" : "rejected"}${note === null ? "" : `: ${note}`}`
      tone = type.endsWith("approved") ? "good" : "bad"
      break
    }
    case "warren.task.leased":
      text = `${t}given to worker ${short(context?.["workerId"])}, attempt ${num(payload["attempt"])}`
      break
    case "warren.task.started":
      text = `${t}started`
      break
    case "warren.task.progress": {
      const pct = payload["percent"]
      const msg = str(payload["message"])
      text = `${t}${typeof pct === "number" ? `${Math.round(pct)}% ` : ""}${msg ?? ""}`.trimEnd()
      tone = "dim"
      break
    }
    case "warren.task.succeeded":
      text = `${t}succeeded`
      tone = "good"
      break
    case "warren.task.failed":
      text = `${t}failed: ${str(payload["error"]) ?? "no message"}`
      tone = "bad"
      break
    case "warren.task.requeued":
      text = `${t}back in the queue (${str(payload["reason"]) ?? "?"})`
      tone = "warn"
      break
    case "warren.task.cancel_requested":
      text = `${t}cancellation requested${str(payload["reason"]) ? ` (${str(payload["reason"])})` : ""}`
      tone = "warn"
      break
    case "warren.task.cancelled":
      text = `${t}cancelled (${str(payload["by"]) ?? "?"})`
      tone = "warn"
      break
    case "warren.usage.recorded":
    case "warren.usage.revised": {
      const r = obj(payload["record"] ?? payload)
      const cost = str(r["estimatedCostMicros"])
      text =
        `${str(r["model"]) ?? "model"}: ${num(r["inputTokens"])} in, ${num(r["outputTokens"])} out` +
        (cost === null ? "" : `, est. ${money(BigInt(cost), str(r["currency"]) ?? "")}`) +
        (type.endsWith("revised") ? " (revised)" : "")
      break
    }
    case "warren.worker.connected": {
      const labels = Array.isArray(payload["labels"]) ? payload["labels"].map(String).join(",") : ""
      text =
        `worker ${short(context?.["workerId"])} connected, ${num(payload["slots"])} slots` +
        (labels === "" ? "" : `, ${labels}`) +
        (str(payload["replacedSessionId"]) === null ? "" : " (replaced its earlier connection)")
      tone = "good"
      break
    }
    case "warren.worker.disconnected":
      text = `worker ${short(context?.["workerId"])} disconnected: ${str(payload["reason"]) ?? "?"}`
      tone = "warn"
      break
    case "warren.admission.admitted":
      text =
        `${t}model call ${short(payload["admissionId"])} may go: ${call(payload)}` +
        (payload["limited"] === false ? " (no limits known)" : "")
      tone = "dim"
      break
    case "warren.admission.deferred":
      text =
        `${t}model call ${short(payload["admissionId"])} must wait ` +
        `${(num(payload["retryAfterMs"]) / 1000).toFixed(1)} s (${str(payload["reason"]) ?? "?"}): ${call(payload)}`
      tone = "warn"
      break
    case "warren.admission.finished": {
      const outcome = str(payload["outcome"]) ?? "?"
      const cooldown = num(payload["cooldownMs"])
      text =
        `${t}model call ${short(payload["admissionId"])} ended ${outcome.replaceAll("_", " ")}: ` +
        `${str(payload["provider"]) ?? "?"}/${str(payload["model"]) ?? "?"}, ` +
        `${num(payload["inputTokens"])} in, ${num(payload["outputTokens"])} out` +
        (cooldown > 0 ? `, provider paused ${(cooldown / 1000).toFixed(1)} s` : "")
      tone = outcome === "ok" ? "dim" : outcome === "rate_limited" ? "bad" : "warn"
      break
    }
    case "warren.reservation.granted":
      text = `budget reserved ${short(obj(payload["reservation"])["id"])}`
      break
    case "warren.reservation.denied":
      text = `budget refused ${short(payload["reservationId"])}`
      tone = "bad"
      break
    case "warren.intervention.message":
      text = `message to ${recipient(obj(payload["to"]))}: ${str(payload["text"]) ?? ""}`
      tone = "warn"
      break
    case "warren.reservation.settled":
    case "warren.reservation.released":
      text = `budget ${type.split(".").at(-1)} ${short(obj(payload["reservation"])["id"])}`
      tone = "dim"
      break
    default:
      text = type.startsWith("warren.task.")
        ? `${t}${type.slice("warren.task.".length).replaceAll("_", " ")}`
        : `${type} by ${actor.kind} ${short(actor.id)}`
      if (!type.startsWith("warren.")) tone = "dim"
  }
  return {
    seq: e.seq,
    time: e.envelope.time,
    type: printable(type, 60),
    topic: topicOf(type),
    tone,
    text: printable(text),
    actor: printable(`${actor.kind} ${short(actor.id)}`, 30),
    taskId: task ?? null,
    byPerson: isByPerson(type, actor.kind),
    envelope: e.envelope,
  }
}

/**
 * The event as indented JSON, one screen line per entry, with control characters made
 * visible so that event content cannot move the cursor.
 */
export function detailLines(l: FeedLine): string[] {
  const json = JSON.stringify({ seq: l.seq, ...l.envelope }, null, 2)
  return json.split("\n").map((row) => printable(row, 2000))
}

/** Estimated money from millionths: `1.2345 USD`. */
export function money(micros: bigint, currency: string): string {
  const sign = micros < 0n ? "-" : ""
  const abs = micros < 0n ? -micros : micros
  const whole = abs / 1_000_000n
  const frac = (abs % 1_000_000n).toString().padStart(6, "0").slice(0, 4)
  return `${sign}${whole}.${frac}${currency === "" ? "" : ` ${currency}`}`
}

function attemptOf(task: TaskView, number: number, time: string): AttemptView {
  return (
    task.attempts.find((a) => a.number === number) ?? {
      number,
      workerId: null,
      leaseId: null,
      sessionId: null,
      leasedAt: null,
      startedAt: null,
      endedAt: null,
      outcome: "assigned",
      detail: null,
      progressUpdates: 0,
      pacingWaits: 0,
      inputTokens: 0,
      outputTokens: 0,
      // An attempt first seen mid-way (history cut off) still gets a row.
      ...(number > 0 && { leasedAt: time }),
    }
  )
}

function withAttempt(task: TaskView, next: AttemptView): TaskView {
  const others = task.attempts.filter((a) => a.number !== next.number)
  return { ...task, attempts: [...others, next].sort((a, b) => a.number - b.number) }
}

function nextTask(
  prev: TaskView | undefined,
  e: StoredEvent,
  entry: FeedLine,
): TaskView | undefined {
  const { type, payload, context, time, actor } = e.envelope
  const id = context?.["taskId"]
  if (id === undefined) return undefined
  const start: TaskView = prev ?? {
    id,
    kind: "?",
    state: "queued",
    attempt: 0,
    workerId: null,
    percent: null,
    message: null,
    error: null,
    cancelRequested: false,
    updatedAt: time,
    inputTokens: 0,
    outputTokens: 0,
    createdAt: null,
    createdBy: null,
    createdById: null,
    session: null,
    correlationId: null,
    attempts: [],
    decision: null,
    timeline: [],
  }
  const timeline = [...start.timeline, entry]
  const base: TaskView = {
    ...start,
    updatedAt: time,
    timeline:
      timeline.length > TASK_TIMELINE_LIMIT
        ? timeline.slice(timeline.length - TASK_TIMELINE_LIMIT)
        : timeline,
  }
  const number = num(payload["attempt"]) || base.attempt
  const current = attemptOf(base, number, time)
  const end = (outcome: AttemptOutcome, detail: string | null): TaskView =>
    number === 0 ? base : withAttempt(base, { ...current, endedAt: time, outcome, detail })
  const what = type.slice("warren.task.".length)
  switch (what) {
    case "created":
      return {
        ...base,
        state: payload["proposed"] === true ? "proposed" : base.state,
        kind: printable(str(payload["kind"]) ?? "?", 40),
        createdAt: time,
        createdBy: printable(`${actor.kind} ${short(actor.id)}`, 30),
        createdById: actor.id,
        session: sessionOf(payload["session"]),
        correlationId: str((e.envelope as { correlationId?: unknown }).correlationId),
      }
    case "approved":
    case "rejected":
      return {
        ...base,
        state: what === "approved" ? "queued" : "rejected",
        decision: {
          verdict: what,
          by: printable(`${actor.kind} ${short(actor.id)}`, 30),
          at: time,
          note: printableOrNull(str(payload["note"])),
        },
      }
    case "leased":
      return withAttempt(
        {
          ...base,
          state: "leased",
          attempt: number,
          workerId: context?.["workerId"] ?? null,
          percent: null,
          message: null,
          error: null,
        },
        {
          ...current,
          workerId: context?.["workerId"] ?? null,
          leaseId: context?.["leaseId"] ?? null,
          sessionId: printableOrNull(str(payload["sessionId"])),
          leasedAt: time,
          outcome: "assigned",
        },
      )
    case "started":
      return withAttempt(
        { ...base, state: "running", attempt: number },
        { ...current, startedAt: time, outcome: "running" },
      )
    case "progress":
      return withAttempt(
        {
          ...base,
          state: "running",
          percent: typeof payload["percent"] === "number" ? payload["percent"] : base.percent,
          message:
            str(payload["message"]) === null
              ? base.message
              : printable(str(payload["message"])!, 80),
        },
        { ...current, outcome: "running", progressUpdates: current.progressUpdates + 1 },
      )
    case "succeeded":
      return { ...end("succeeded", null), state: "succeeded", percent: 100 }
    case "failed": {
      const error = printable(str(payload["error"]) ?? "", 300)
      return { ...end("failed", error), state: "failed", error }
    }
    case "requeued":
      return {
        // After a lost lease the attempt keeps that outcome; the requeue is its consequence.
        ...(current.outcome === "lease_expired" || current.outcome === "lease_released"
          ? end(current.outcome, `requeued (${str(payload["reason"]) ?? "?"})`)
          : end("requeued", str(payload["reason"]))),
        state: "queued",
        workerId: null,
        percent: null,
      }
    case "cancel_requested":
      return { ...base, cancelRequested: true }
    case "cancelled":
      return { ...end("cancelled", str(payload["by"])), state: "cancelled" }
    case "lease_expired":
    case "lease_released":
      return end(what, null)
    default:
      return base
  }
}

/**
 * Folds events into what the screen shows. Pure, and safe to repeat: an event at or below
 * `lastSeq` is ignored, so a page fetched twice changes nothing.
 */
export function apply(state: ViewState, events: readonly StoredEvent[]): ViewState {
  let last = BigInt(state.lastSeq)
  const fresh = events.filter((e) => {
    const seq = BigInt(e.seq)
    if (seq <= last) return false
    last = seq
    return true
  })
  if (fresh.length === 0) return state

  const tasks = new Map(state.tasks)
  const usage = new Map(state.usage)
  const connections = new Map(state.connections)
  const lines: FeedLine[] = []
  const totals = { ...state.totals, costMicros: { ...state.totals.costMicros } }
  for (const e of fresh) {
    const { type, payload, context } = e.envelope
    const entry = line(e)
    lines.push(entry)
    totals.events++
    if (type.startsWith("warren.task.")) {
      const id = context?.["taskId"]
      const next = nextTask(id === undefined ? undefined : tasks.get(id), e, entry)
      if (next !== undefined) tasks.set(next.id, next)
    } else if (type === "warren.usage.recorded" || type === "warren.usage.revised") {
      const r = obj(payload["record"] ?? payload)
      const id = str(r["id"]) ?? e.envelope.id
      const cost = str(r["estimatedCostMicros"])
      const now: Usage = {
        input: num(r["inputTokens"]),
        output: num(r["outputTokens"]),
        cached: num(r["cacheReadTokens"]) + num(r["cacheWriteTokens"]),
        cost: cost !== null && /^-?\d+$/.test(cost) ? BigInt(cost) : null,
        currency: str(r["currency"]),
        taskId: str(r["taskId"]),
      }
      const before = usage.get(id)
      usage.set(id, now)
      if (before === undefined) totals.modelCalls++
      totals.inputTokens += now.input - (before?.input ?? 0)
      totals.outputTokens += now.output - (before?.output ?? 0)
      totals.cachedTokens += now.cached - (before?.cached ?? 0)
      for (const [u, sign] of [
        [before, -1n],
        [now, 1n],
      ] as const) {
        if (u === undefined || u.cost === null || u.currency === null) continue
        totals.costMicros[u.currency] = (totals.costMicros[u.currency] ?? 0n) + sign * u.cost
      }
      const task = now.taskId === null ? undefined : tasks.get(now.taskId)
      if (task !== undefined) {
        const dIn = now.input - (before?.input ?? 0)
        const dOut = now.output - (before?.output ?? 0)
        const timeline = [...task.timeline, entry].slice(-TASK_TIMELINE_LIMIT)
        const attempt = task.attempts.find((a) => a.number === task.attempt)
        const withUsage: TaskView = {
          ...task,
          timeline,
          inputTokens: task.inputTokens + dIn,
          outputTokens: task.outputTokens + dOut,
        }
        tasks.set(
          task.id,
          attempt === undefined
            ? withUsage
            : withAttempt(withUsage, {
                ...attempt,
                inputTokens: attempt.inputTokens + dIn,
                outputTokens: attempt.outputTokens + dOut,
              }),
        )
      }
    } else if (type === "warren.reservation.denied") {
      totals.reservationsDenied++
    } else if (type === "warren.worker.connected" || type === "warren.worker.disconnected") {
      const id = context?.["workerId"]
      if (id !== undefined) {
        connections.set(id, {
          online: type.endsWith(".connected"),
          at: e.envelope.time,
          sessionId: str(payload["sessionId"]),
          reason: type.endsWith(".connected") ? null : printableOrNull(str(payload["reason"])),
        })
      }
    } else if (type.startsWith("warren.admission.")) {
      const waited = type === "warren.admission.deferred"
      if (waited) totals.pacingWaits++
      if (type === "warren.admission.admitted") totals.pacingAdmitted++
      const id = context?.["taskId"]
      const task = id === undefined ? undefined : tasks.get(id)
      if (task !== undefined) {
        const withLine = {
          ...task,
          timeline: [...task.timeline, entry].slice(-TASK_TIMELINE_LIMIT),
        }
        const attempt = task.attempts.find((a) => a.leaseId === context?.["leaseId"])
        tasks.set(
          task.id,
          attempt === undefined || !waited
            ? withLine
            : withAttempt(withLine, { ...attempt, pacingWaits: attempt.pacingWaits + 1 }),
        )
      }
    }
  }
  const feed = [...state.feed, ...lines]
  return {
    lastSeq: last.toString(),
    tasks,
    feed: feed.length > FEED_LIMIT ? feed.slice(feed.length - FEED_LIMIT) : feed,
    totals,
    connections,
    usage,
  }
}

/** Unfinished states, the ones that need someone first. */
const ACTIVE: readonly TaskState[] = ["proposed", "running", "leased", "queued"]

/** Tasks for the table: unfinished first (running, leased, queued), then the most recent. */
export function visibleTasks(state: ViewState, rows: number): TaskView[] {
  const all = [...state.tasks.values()]
  const rank = (t: TaskView): number => {
    const i = ACTIVE.indexOf(t.state)
    return i === -1 ? ACTIVE.length : i
  }
  all.sort((a, b) => rank(a) - rank(b) || (a.updatedAt < b.updatedAt ? 1 : -1))
  return all.slice(0, Math.max(0, rows))
}

export function taskCounts(state: ViewState): Record<TaskState, number> {
  const counts: Record<TaskState, number> = {
    proposed: 0,
    rejected: 0,
    queued: 0,
    leased: 0,
    running: 0,
    succeeded: 0,
    failed: 0,
    cancelled: 0,
  }
  for (const t of state.tasks.values()) counts[t.state]++
  return counts
}
