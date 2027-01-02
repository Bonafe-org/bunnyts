import {
  Box,
  Text,
  useAnimation,
  useApp,
  useInput,
  useIsScreenReaderEnabled,
  useWindowSize,
} from "ink"
import { createContext, type ReactNode, useContext, useEffect, useState } from "react"
import {
  type BarGlyphs,
  BLOCK_BAR,
  bar,
  bounce,
  cells,
  clip,
  column,
  elapsed,
  fitItems,
  LINE_BAR,
  meter,
  SPINNER_DOTS,
  SPINNER_LINE,
  thumb,
} from "./bars.ts"
import type { WorkerView } from "./client.ts"
import type { Status } from "./feed.ts"
import {
  type AttemptView,
  detailLines,
  type FeedLine,
  money,
  printable,
  taskCounts,
  type TaskView,
  type Tone,
  type Topic,
  type ViewState,
  visibleTasks,
} from "./state.ts"
import {
  type EventColumns,
  type Layout,
  layout,
  MIN_COLUMNS,
  MIN_ROWS,
  type TaskColumns,
  type WorkerColumns,
} from "./layout.ts"

export interface Snapshot {
  readonly view: ViewState
  readonly workers: readonly WorkerView[]
  readonly status: Status
}

/** What the viewer can do besides looking. Absent in a read-only viewer. */
export interface Actions {
  /** The input a worker would be given, so a person sees what they are approving. */
  task(
    id: string,
  ): Promise<{ input: unknown; requiredLabels: readonly string[]; maxAttempts: number }>
  decide(id: string, verdict: "approve" | "reject"): Promise<void>
}

export interface Store {
  get(): Snapshot
  subscribe(listener: () => void): () => void
}

const TONE: Record<Tone, string | null> = {
  info: null,
  good: "green",
  bad: "red",
  warn: "yellow",
  dim: "gray",
}

interface Icons {
  readonly app: string
  readonly workers: string
  readonly tasks: string
  readonly events: string
  readonly state: Record<TaskView["state"], string>
  readonly topic: Record<Topic, string>
  readonly bar: BarGlyphs
  readonly spinner: { readonly interval: number; readonly frames: readonly string[] }
  readonly focus: string
  readonly scroll: { readonly thumb: string; readonly track: string }
}

const EMOJI: Icons = {
  app: "🐇 ",
  workers: "🤖 ",
  tasks: "📋 ",
  events: "📡 ",
  state: {
    proposed: "✋",
    queued: "⏳",
    leased: "📦",
    running: "🚀",
    succeeded: "✅",
    failed: "❌",
    cancelled: "🚫",
    rejected: "⛔",
  },
  topic: {
    task: "📋",
    worker: "🔌",
    pacing: "🚦",
    usage: "🧮",
    budget: "💰",
    knowledge: "📚",
    person: "🙋",
    other: "🔹",
  },
  bar: LINE_BAR,
  spinner: SPINNER_DOTS,
  focus: "▸",
  scroll: { thumb: "┃", track: "┆" },
}

/** For terminals that draw emoji badly: single-width symbols. */
const SYMBOLS: Icons = {
  app: "",
  workers: "",
  tasks: "",
  events: "",
  state: {
    proposed: "?",
    queued: "·",
    leased: "»",
    running: "▶",
    succeeded: "✔",
    failed: "✖",
    cancelled: "⊘",
    rejected: "⊘",
  },
  topic: {
    task: "■",
    worker: "◆",
    pacing: "◷",
    usage: "Σ",
    budget: "$",
    knowledge: "✎",
    person: "!",
    other: "·",
  },
  bar: BLOCK_BAR,
  spinner: SPINNER_LINE,
  focus: ">",
  scroll: { thumb: "█", track: "░" },
}

const IconSet = createContext<Icons>(EMOJI)
/** False where nothing should move: screen readers, and when asked. */
const Motion = createContext(true)

const ACTOR_COLOR: Record<string, string> = {
  human: "cyan",
  agent: "magenta",
  worker: "blue",
  service: "gray",
}

const STATE_COLOR: Record<TaskView["state"], string> = {
  proposed: "magenta",
  rejected: "red",
  queued: "gray",
  leased: "cyan",
  running: "blue",
  succeeded: "green",
  failed: "red",
  cancelled: "yellow",
}

const OUTCOME_COLOR: Record<AttemptView["outcome"], string> = {
  assigned: "cyan",
  running: "blue",
  succeeded: "green",
  failed: "red",
  cancelled: "yellow",
  requeued: "yellow",
  lease_expired: "red",
  lease_released: "yellow",
}

const FILTERS: readonly (Topic | "all")[] = [
  "all",
  "task",
  "worker",
  "pacing",
  "usage",
  "budget",
  "knowledge",
  "person",
  "other",
]

/** `color` only when there is one: Ink's props do not accept an explicit undefined. */
const color = (c: string | null | undefined): { color: string } | Record<string, never> =>
  c === null || c === undefined ? {} : { color: c }

const clock = (iso: string | null): string => {
  if (iso === null) return "--:--:--"
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? "--:--:--" : d.toTimeString().slice(0, 8)
}
const tail = (id: string | null): string => (id === null ? "------" : id.slice(-6))

function seconds(from: string | null, to: string | null): string {
  if (from === null || to === null) return ""
  const ms = new Date(to).getTime() - new Date(from).getTime()
  if (!Number.isFinite(ms) || ms < 0) return ""
  return ms < 10_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 1000)} s`
}

/** Turns while something is going on. A fixed mark where nothing should move. */
function Spinner() {
  const icons = useContext(IconSet)
  const moving = useContext(Motion)
  const { frame } = useAnimation({ interval: icons.spinner.interval, isActive: moving })
  const frames = icons.spinner.frames
  return <Text aria-hidden>{moving ? frames[frame % frames.length] : "…"}</Text>
}

/** A bar for work that has not said how far it is. */
function Indeterminate({ width }: { width: number }) {
  const icons = useContext(IconSet)
  const moving = useContext(Motion)
  const { frame } = useAnimation({ interval: 120, isActive: moving })
  if (!moving) return <Text dimColor>{icons.bar.empty.repeat(width)}</Text>
  const b = bounce(frame, width, icons.bar)
  return (
    <Text aria-label="working">
      <Text dimColor>{b.before}</Text>
      <Text color="blue">{b.block}</Text>
      <Text dimColor>{b.after}</Text>
    </Text>
  )
}

function ProgressBar({ fraction, width, tint }: { fraction: number; width: number; tint: string }) {
  const icons = useContext(IconSet)
  const b = bar(fraction, width, icons.bar)
  return (
    <Text aria-label={`${Math.round(fraction * 100)} percent`}>
      <Text color={tint}>{b.filled}</Text>
      <Text dimColor>{b.rest}</Text>
    </Text>
  )
}

/** Time since `since`, counting while it is on screen. */
function Elapsed({ since, width }: { since: string; width: number }) {
  const moving = useContext(Motion)
  useAnimation({ interval: 1000, isActive: moving })
  const text = elapsed(Date.now() - new Date(since).getTime())
  return <Text color="blue">{text.padStart(width)}</Text>
}

function StatusLine({ status, width }: { status: Status; width: number }) {
  switch (status.kind) {
    case "live":
      return <Text color="green">● live</Text>
    case "catching_up":
      return (
        <Text color="cyan">
          <Spinner /> {clip(`reading history (${status.events} events)`, width - 2)}
        </Text>
      )
    case "retrying":
      return (
        <Text color="yellow">
          <Spinner /> {clip(`${status.reason}; trying again in ${status.inSeconds} s`, width - 2)}
        </Text>
      )
    case "stopped":
      return <Text color="red">■ {clip(`stopped: ${status.reason}`, width - 2)}</Text>
  }
}

/** A titled area. With borders the title sits on the top edge, so it costs no row. */
function Panel({
  title,
  focused = false,
  bordered,
  width,
  rows,
  children,
}: {
  title: ReactNode
  focused?: boolean
  bordered: boolean
  width: number
  /** Rows of content. The panel keeps this height even when it has less to show. */
  rows: number
  children: ReactNode
}) {
  const icons = useContext(IconSet)
  const mark = focused ? `${icons.focus} ` : ""
  if (!bordered) {
    return (
      <Box flexDirection="column" width={width} height={rows + 1}>
        <Text bold wrap="truncate-end" {...color(focused ? "cyan" : "blue")}>
          {mark}
          {title}
        </Text>
        {children}
      </Box>
    )
  }
  return (
    <Box
      flexDirection="column"
      width={width}
      height={rows + 2}
      borderStyle="round"
      borderColor={focused ? "cyan" : "gray"}
      paddingX={1}
    >
      <Box marginTop={-1} height={1} flexShrink={0}>
        <Text bold wrap="truncate-end" {...color(focused ? "cyan" : "blue")}>
          {" "}
          {mark}
          {title}{" "}
        </Text>
      </Box>
      {children}
    </Box>
  )
}

function WorkerRow({
  w,
  connection,
  cols,
}: {
  w: WorkerView
  connection: ViewState["connections"] extends ReadonlyMap<string, infer C> ? C | undefined : never
  cols: WorkerColumns
}) {
  const online = w.status === "online"
  const m = meter(w.activeLeases, w.slots)
  const last =
    connection === undefined
      ? ""
      : connection.online
        ? ` · connected ${clock(connection.at)}`
        : ` · left ${clock(connection.at)} (${connection.reason ?? "?"})`
  return (
    <Text wrap="truncate-end">
      <Text color={online ? "green" : "gray"}>{online ? "● " : "○ "}</Text>
      {cols.id && <Text dimColor>{tail(w.id)} </Text>}
      <Text dimColor={!online}>{column(w.name, cols.name)}</Text>{" "}
      <Text aria-label={`${w.activeLeases} of ${w.slots} slots busy`}>
        <Text color={w.activeLeases >= w.slots && w.slots > 0 ? "yellow" : "blue"}>{m.on}</Text>
        <Text dimColor>{m.off}</Text>
      </Text>{" "}
      <Text dimColor>
        {w.activeLeases}/{w.slots} busy
        {cols.labels && w.labels.length > 0 ? ` · ${w.labels.join(",")}` : ""}
        {cols.connection ? last : !online && connection?.online === false ? " · left" : ""}
      </Text>
    </Text>
  )
}

/** The progress column: a bar while it runs, nothing to draw before and after. */
function TaskProgress({ t, width }: { t: TaskView; width: number }) {
  const percent = t.percent === null ? null : Math.min(100, Math.max(0, Math.round(t.percent)))
  const label = (percent === null ? "" : `${percent}%`).padStart(5)
  if (t.state === "running" && percent === null) {
    return (
      <Text>
        <Indeterminate width={width} />
        {label}
      </Text>
    )
  }
  if (percent !== null && (t.state === "running" || t.state === "leased")) {
    return (
      <Text>
        <ProgressBar fraction={percent / 100} width={width} tint="blue" />
        {label}
      </Text>
    )
  }
  if (percent !== null && (t.state === "succeeded" || t.state === "failed")) {
    return (
      <Text dimColor>
        <ProgressBar
          fraction={percent / 100}
          width={width}
          tint={t.state === "succeeded" ? "green" : "red"}
        />
        {label}
      </Text>
    )
  }
  return <Text>{" ".repeat(width + 5)}</Text>
}

function TaskRow({
  t,
  selected,
  width,
  cols,
}: {
  t: TaskView
  selected: boolean
  width: number
  cols: TaskColumns
}) {
  const icons = useContext(IconSet)
  const icon = icons.state[t.state]
  const meta = cols.meta ? `try ${t.attempt} · ${tail(t.workerId)} ` : ""
  const started = t.attempts.at(-1)?.startedAt ?? null
  const flags =
    (t.cancelRequested && t.state !== "cancelled" ? "stopping " : "") +
    (t.state === "proposed" ? "needs approval " : "")
  const tokens = t.inputTokens + t.outputTokens
  const note = t.state === "failed" ? (t.error ?? "") : (t.message ?? "")
  const used =
    1 +
    cells(icon) +
    1 +
    (cols.id ? 7 : 0) +
    cols.kind +
    1 +
    10 +
    cols.bar +
    6 +
    cells(meta) +
    (cols.time ? 9 : 0) +
    cells(flags)
  const rest = clip(`${tokens > 0 ? `${tokens} tok ` : ""}${note}`, width - used)
  return (
    <Text inverse={selected} wrap="truncate-end">
      {selected ? icons.focus : " "}
      {icon} {cols.id && <Text dimColor>{tail(t.id)} </Text>}
      {column(t.kind, cols.kind)} <Text color={STATE_COLOR[t.state]}>{column(t.state, 9)}</Text>{" "}
      <TaskProgress t={t} width={cols.bar} /> <Text dimColor>{meta}</Text>
      {cols.time &&
        (t.state === "running" && started !== null ? (
          <Elapsed since={started} width={8} />
        ) : (
          <Text dimColor>{clock(t.updatedAt)}</Text>
        ))}
      {cols.time && " "}
      {flags !== "" && <Text color={t.state === "proposed" ? "magenta" : "yellow"}>{flags}</Text>}
      <Text {...color(t.state === "failed" ? "red" : null)}>{rest}</Text>
    </Text>
  )
}

function EventRow({
  l,
  selected,
  width,
  cols,
}: {
  l: FeedLine
  selected: boolean
  width: number
  cols: EventColumns
}) {
  const icons = useContext(IconSet)
  // A person stepping in is marked whatever the event is about.
  const icon = icons.topic[l.byPerson ? "person" : l.topic]
  const type = cols.type ? ` [${l.type}]` : ""
  const used = 1 + cells(icon) + 1 + 9 + (cols.seq ? 8 : 0) + (cols.actor ? 16 : 0) + cells(type)
  return (
    <Text inverse={selected} wrap="truncate-end" {...color(TONE[l.tone])}>
      {selected ? icons.focus : " "}
      {icon}{" "}
      <Text dimColor>
        {clock(l.time)} {cols.seq && `#${column(l.seq, 6)} `}
      </Text>
      {cols.actor && (
        <Text {...color(ACTOR_COLOR[l.actor.split(" ")[0] ?? ""])}>{column(l.actor, 15)} </Text>
      )}
      {clip(l.text, width - used)}
      <Text dimColor>{type}</Text>
    </Text>
  )
}

interface Line {
  readonly key: string
  readonly node: ReactNode
}

/** A window over lines, with a scroll bar when they do not all fit. */
function Scroll({ lines, offset, rows }: { lines: readonly Line[]; offset: number; rows: number }) {
  const icons = useContext(IconSet)
  // Scrolling past the end stops at the last screenful.
  const start = Math.max(0, Math.min(offset, lines.length - rows))
  const shown = lines.slice(start, start + rows)
  const t = thumb(lines.length, rows, start)
  return (
    <Box height={rows}>
      <Box flexDirection="column" flexGrow={1}>
        {shown.map((l) => (
          <Box key={l.key} height={1}>
            {l.node}
          </Box>
        ))}
      </Box>
      {t !== null && (
        <Box flexDirection="column" width={1} aria-hidden>
          {Array.from({ length: rows }, (_, i) =>
            i >= t.from && i < t.to ? (
              <Text key={i} color="cyan">
                {icons.scroll.thumb}
              </Text>
            ) : (
              <Text key={i} dimColor>
                {icons.scroll.track}
              </Text>
            ),
          )}
        </Box>
      )}
    </Box>
  )
}

/** `lines 1-9 of 40`, for the bottom of a detail screen. */
function position(total: number, offset: number, rows: number): string {
  const start = Math.max(0, Math.min(offset, total - rows))
  const end = Math.min(total, start + rows)
  return `lines ${total === 0 ? 0 : start + 1}-${end} of ${total}`
}

function attemptLine(a: AttemptView, width: number): ReactNode {
  const took = seconds(a.startedAt ?? a.leasedAt, a.endedAt)
  return (
    <Text wrap="truncate-end">
      {" "}
      try {column(String(a.number), 2)}{" "}
      <Text color={OUTCOME_COLOR[a.outcome]}>{column(a.outcome, 14)}</Text>{" "}
      <Text dimColor>
        worker {tail(a.workerId)} · lease {tail(a.leaseId)}
        {took === "" ? "" : ` · ${took}`} · {a.progressUpdates} updates ·{" "}
        {a.inputTokens + a.outputTokens} tok
        {a.pacingWaits > 0 ? ` · ${a.pacingWaits} pacing waits` : ""} · assigned {clock(a.leasedAt)}{" "}
        · started {clock(a.startedAt)} · ended {clock(a.endedAt)}
      </Text>
      {a.detail === null ? "" : ` ${clip(a.detail, Math.max(10, width - 30))}`}
    </Text>
  )
}

function taskLines(
  t: TaskView,
  input: readonly string[] | null,
  width: number,
  cols: EventColumns,
): Line[] {
  return [
    { key: "h-i", node: <Text bold>Input given to the worker</Text> },
    ...(input === null
      ? [{ key: "i-none", node: <Text dimColor> not read yet</Text> }]
      : input.map((text, i) => ({ key: `i-${i}`, node: <Text> {clip(text, width - 1)}</Text> }))),
    { key: "h-a", node: <Text bold>Attempts</Text> },
    ...(t.attempts.length === 0
      ? [{ key: "a-none", node: <Text dimColor> not given to a worker yet</Text> }]
      : t.attempts.map((a) => ({ key: `a-${a.number}`, node: attemptLine(a, width) }))),
    { key: "h-t", node: <Text bold>Timeline ({t.timeline.length} events)</Text> },
    ...t.timeline.map((l) => ({
      key: `t-${l.seq}`,
      node: <EventRow l={l} selected={false} width={width} cols={cols} />,
    })),
  ]
}

/** What is said about a task above its scrolling part. */
function taskSummary(t: TaskView, width: number, rows: number): ReactNode[] {
  const out: ReactNode[] = [
    <Text key="meta" dimColor wrap="truncate-end">
      kind {t.kind} · created {clock(t.createdAt)} by {t.createdBy ?? "?"} · attempt {t.attempt} ·{" "}
      {t.inputTokens} in / {t.outputTokens} out tokens
      {t.cancelRequested ? " · cancellation requested" : ""}
    </Text>,
  ]
  if (rows >= 16) {
    out.push(
      <Text key="corr" dimColor wrap="truncate-end">
        correlation {t.correlationId ?? "?"}
      </Text>,
    )
  }
  if (t.state === "running" || t.state === "leased") {
    const barWidth = Math.max(6, Math.min(40, width - 30))
    out.push(
      <Text key="bar" wrap="truncate-end">
        {t.percent === null ? (
          <Indeterminate width={barWidth} />
        ) : (
          <ProgressBar fraction={t.percent / 100} width={barWidth} tint="blue" />
        )}{" "}
        {t.percent === null ? "" : `${Math.round(t.percent)}% `}
        <Text dimColor>{clip(t.message ?? "", Math.max(0, width - barWidth - 6))}</Text>
      </Text>,
    )
  }
  if (t.state === "proposed") {
    out.push(
      <Text key="proposed" color="magenta" wrap="truncate-end">
        Proposed by {t.createdBy ?? "?"}. No worker sees it until a person approves it.
      </Text>,
    )
  }
  if (t.decision !== null) {
    out.push(
      <Text key="decision" color={t.decision.verdict === "approved" ? "green" : "red"}>
        {t.decision.verdict} by {t.decision.by} at {clock(t.decision.at)}
        {t.decision.note === null ? "" : `: ${clip(t.decision.note, width - 50)}`}
      </Text>,
    )
  }
  if (t.error !== null) {
    out.push(
      <Text key="error" color="red">
        {clip(t.error, width)}
      </Text>,
    )
  }
  return out
}

/** Key hints, most useful first; the ones that do not fit are left out. */
function Hints({ items, width }: { items: readonly string[]; width: number }) {
  const { kept, dropped } = fitItems(items, width - 2, "  ")
  return (
    <Text wrap="truncate-end">
      {kept.map((item, i) => {
        const space = item.indexOf(" ")
        return (
          <Text key={item}>
            {i > 0 && "  "}
            <Text bold color="cyan">
              {item.slice(0, space)}
            </Text>
            <Text dimColor>{item.slice(space)}</Text>
          </Text>
        )
      })}
      {dropped && <Text dimColor> …</Text>}
    </Text>
  )
}

const REFUSALS: Record<string, string> = {
  forbidden: "refused: only a person with write access to the project can decide",
  already_decided: "someone already decided the opposite",
  not_proposed: "this task is no longer waiting for approval",
}

type Detail = { kind: "event"; seq: string } | { kind: "task"; id: string } | null

export function App({
  store,
  title,
  actions,
  emoji = true,
  motion = true,
}: {
  store: Store
  title: string
  actions?: Actions
  emoji?: boolean
  /** False to keep everything still: no spinners, no moving bars, no running clocks. */
  motion?: boolean
}) {
  const icons = emoji ? EMOJI : SYMBOLS
  const screenReader = useIsScreenReaderEnabled()
  const [taskInput, setTaskInput] = useState<{ id: string; lines: readonly string[] } | null>(null)
  const [confirm, setConfirm] = useState<"approve" | "reject" | null>(null)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)
  const { exit } = useApp()
  const { columns, rows } = useWindowSize()
  const [snap, setSnap] = useState(store.get())
  /** The feed as it was when paused; null while following. */
  const [frozen, setFrozen] = useState<readonly FeedLine[] | null>(null)
  const [filter, setFilter] = useState(0)
  const [panel, setPanel] = useState<"events" | "tasks">("events")
  /** Rows up from the newest event, and down from the first task. */
  const [eventCursor, setEventCursor] = useState(0)
  const [taskCursor, setTaskCursor] = useState(0)
  const [detail, setDetail] = useState<Detail>(null)
  const [scroll, setScroll] = useState(0)

  useEffect(() => store.subscribe(() => setSnap(store.get())), [store])
  const { view, workers, status } = snap
  const l: Layout = layout(columns, rows, { workers: workers.length, tasks: view.tasks.size })
  const topic = FILTERS[filter]!
  const source = frozen ?? view.feed

  const openTask = detail?.kind === "task" ? detail.id : null
  const shownTask = openTask === null ? undefined : view.tasks.get(openTask)
  const shownEvent = detail?.kind === "event" ? source.find((e) => e.seq === detail.seq) : undefined
  const summary: ReactNode[] =
    shownTask !== undefined
      ? taskSummary(shownTask, l.inner, rows)
      : shownEvent !== undefined
        ? [
            <Text key="text" wrap="truncate-end" {...color(TONE[shownEvent.tone])}>
              {shownEvent.text}
            </Text>,
          ]
        : []
  // Title, frame, what is said above the lines, the line of messages, the keys.
  const detailRows = Math.max(1, rows - 1 - (l.bordered ? 2 : 1) - summary.length - 2)

  // How far down the open task's lines have actually been on screen, so that approving
  // cannot happen before the whole input was shown.
  const [seenTo, setSeenTo] = useState(0)
  const inputEnd =
    taskInput !== null && taskInput.id === openTask ? 1 + taskInput.lines.length : null
  useEffect(() => setSeenTo(0), [openTask])
  useEffect(() => {
    if (openTask === null || inputEnd === null || l.tooSmall) return
    const top = Math.min(scroll, Math.max(0, inputEnd - detailRows))
    setSeenTo((s) => (top <= s ? Math.max(s, top + detailRows) : s))
  }, [openTask, inputEnd, scroll, detailRows, l.tooSmall])
  useEffect(() => {
    if (openTask === null || actions === undefined) return
    let current = true
    actions.task(openTask).then(
      (t) => {
        if (!current) return
        const text = JSON.stringify(
          { input: t.input, requiredLabels: t.requiredLabels, maxAttempts: t.maxAttempts },
          null,
          2,
        )
        setTaskInput({ id: openTask, lines: text.split("\n").map((s) => printable(s, 400)) })
        // It starts at the top: lines scrolled past before they arrived were never shown.
        setScroll(0)
      },
      () => {},
    )
    return () => {
      current = false
    }
  }, [openTask, actions])

  const filtered =
    topic === "all"
      ? source
      : source.filter((e) => (topic === "person" ? e.byPerson : e.topic === topic))
  const tasks = visibleTasks(view, l.taskRows)
  const cursorE = Math.min(eventCursor, Math.max(0, filtered.length - 1))
  const cursorT = Math.min(taskCursor, Math.max(0, tasks.length - 1))
  // Keep the selected event on screen: the window ends at the cursor or at the newest.
  const end = filtered.length - Math.max(0, cursorE - (l.feedRows - 1))
  const feed = filtered.slice(Math.max(0, end - l.feedRows), end)
  const selectedEvent = filtered[filtered.length - 1 - cursorE]
  const selectedTask = tasks[cursorT]

  useInput((input, key) => {
    if (input === "q" || (key.ctrl && input === "c")) return exit()
    if (l.tooSmall) return
    if (detail !== null) {
      const open = detail.kind === "task" ? store.get().view.tasks.get(detail.id) : undefined
      if (confirm !== null) {
        const verdict = confirm
        setConfirm(null)
        if (input !== "y" || open === undefined || actions === undefined) return
        actions.decide(open.id, verdict).then(
          () => setNotice({ ok: true, text: verdict === "approve" ? "approved" : "rejected" }),
          (err: unknown) => {
            const code = (err as { code?: string }).code ?? "error"
            setNotice({ ok: false, text: REFUSALS[code] ?? `failed: ${code}` })
          },
        )
        return
      }
      if (open?.state === "proposed" && actions !== undefined && (input === "a" || input === "r")) {
        // Approving something unseen would defeat the point.
        if (taskInput?.id !== open.id)
          setNotice({ ok: false, text: "the input has not been read yet" })
        else if (input === "a" && inputEnd !== null && seenTo < inputEnd)
          setNotice({ ok: false, text: "scroll down to read the whole input first" })
        else {
          setNotice(null)
          setConfirm(input === "a" ? "approve" : "reject")
        }
        return
      }
      if (key.escape || key.return || key.backspace) {
        setDetail(null)
        setNotice(null)
      }
      if (key.upArrow) setScroll((s) => Math.max(0, s - 1))
      if (key.downArrow) setScroll((s) => s + 1)
      // A page is what fits, so nothing is skipped on a short terminal.
      if (key.pageUp) setScroll((s) => Math.max(0, s - detailRows))
      if (key.pageDown) setScroll((s) => s + detailRows)
      if (key.home) setScroll(0)
      return
    }
    if (key.tab) setPanel((p) => (p === "events" ? "tasks" : "events"))
    if (input === "f") {
      setFilter((f) => (f + 1) % FILTERS.length)
      setEventCursor(0)
    }
    if (input === " ") {
      setFrozen((p) => (p === null ? store.get().view.feed : null))
      setEventCursor(0)
    }
    if (panel === "events") {
      // Moving the selection holds the list still, or the row would slide away.
      if (key.upArrow) {
        setFrozen((p) => p ?? store.get().view.feed)
        setEventCursor(Math.min(cursorE + 1, Math.max(0, filtered.length - 1)))
      }
      if (key.downArrow) setEventCursor(Math.max(0, cursorE - 1))
      if (key.return && selectedEvent !== undefined) {
        setFrozen((p) => p ?? store.get().view.feed)
        setScroll(0)
        setDetail({ kind: "event", seq: selectedEvent.seq })
      }
    } else {
      if (key.upArrow) setTaskCursor(Math.max(0, cursorT - 1))
      if (key.downArrow) setTaskCursor(Math.min(cursorT + 1, Math.max(0, tasks.length - 1)))
      if (key.return && selectedTask !== undefined) {
        setScroll(0)
        setDetail({ kind: "task", id: selectedTask.id })
      }
    }
  })

  const wrap = (children: ReactNode): ReactNode => (
    <IconSet.Provider value={icons}>
      <Motion.Provider value={motion && !screenReader}>
        <Box flexDirection="column" width={columns} height={rows}>
          {children}
        </Box>
      </Motion.Provider>
    </IconSet.Provider>
  )

  if (l.tooSmall) {
    return wrap(
      <Box flexGrow={1} flexDirection="column" alignItems="center" justifyContent="center">
        <Text color="yellow" wrap="truncate-end">
          Terminal too small: {columns}×{rows}
        </Text>
        <Text dimColor wrap="truncate-end">
          needs {MIN_COLUMNS}×{MIN_ROWS} · q quits
        </Text>
      </Box>,
    )
  }

  const statusWidth = Math.max(8, Math.floor(columns / 2))
  const header = (
    <Box justifyContent="space-between" height={1}>
      <Box flexShrink={1}>
        <Text bold color="magenta" wrap="truncate-end">
          {icons.app}Bunny Warren · <Text color="white">{title}</Text>
        </Text>
      </Box>
      <Box flexShrink={0} marginLeft={1}>
        <StatusLine status={status} width={statusWidth} />
      </Box>
    </Box>
  )

  if (detail !== null) {
    const canDecide = shownTask?.state === "proposed" && actions !== undefined
    const textWidth = l.inner - 1
    const lines: Line[] =
      shownTask !== undefined
        ? taskLines(
            shownTask,
            taskInput?.id === shownTask.id ? taskInput.lines : null,
            textWidth,
            l.event,
          )
        : shownEvent !== undefined
          ? detailLines(shownEvent).map((text, i) => ({
              key: String(i),
              node: <Text>{clip(text, textWidth)}</Text>,
            }))
          : []
    const heading =
      shownTask !== undefined ? (
        <>
          {icons.state[shownTask.state]} Task {shownTask.id}{" "}
          <Text color={STATE_COLOR[shownTask.state]}>{shownTask.state}</Text>
        </>
      ) : shownEvent !== undefined ? (
        <>
          {icons.topic[shownEvent.topic]} Event #{shownEvent.seq}{" "}
          <Text dimColor>{shownEvent.type}</Text>
        </>
      ) : (
        "Gone"
      )
    const unread = canDecide && inputEnd !== null && seenTo < inputEnd
    return wrap(
      <>
        {header}
        <Panel
          title={heading}
          focused
          bordered={l.bordered}
          width={columns}
          rows={summary.length + detailRows}
        >
          {summary}
          {lines.length === 0 ? (
            <Text dimColor>no longer in memory</Text>
          ) : (
            <Scroll lines={lines} offset={scroll} rows={detailRows} />
          )}
        </Panel>
        <Box justifyContent="space-between" height={1}>
          <Box flexShrink={1}>
            {confirm !== null ? (
              <Text bold color={confirm === "approve" ? "green" : "red"} wrap="truncate-end">
                {confirm === "approve"
                  ? "Approve this task exactly as shown above?"
                  : "Reject this task? It will never run."}{" "}
                y to confirm, any other key to go back
              </Text>
            ) : notice !== null ? (
              <Text color={notice.ok ? "green" : "red"} wrap="truncate-end">
                {notice.ok ? "✔ " : "✖ "}
                {notice.text}
              </Text>
            ) : unread && inputEnd !== null ? (
              <Text wrap="truncate-end">
                <Text dimColor>input read </Text>
                <ProgressBar fraction={seenTo / inputEnd} width={12} tint="magenta" />
                <Text dimColor>
                  {" "}
                  {Math.min(seenTo, inputEnd)}/{inputEnd} lines
                </Text>
              </Text>
            ) : canDecide ? (
              <Text color="green">✔ input read in full</Text>
            ) : (
              <Text> </Text>
            )}
          </Box>
          <Box flexShrink={0} marginLeft={1}>
            <Text dimColor>{position(lines.length, scroll, detailRows)}</Text>
          </Box>
        </Box>
        <Hints
          width={columns}
          items={[
            ...(canDecide ? ["a approve", "r reject"] : []),
            "esc back",
            "↑↓ scroll",
            "pgup/pgdn page",
            "q quit",
          ]}
        />
      </>,
    )
  }

  const t = view.totals
  const cost = Object.entries(t.costMicros)
    .map(([currency, micros]) => money(micros, currency))
    .join(" + ")
  const c = taskCounts(view)
  const online = workers.filter((w) => w.status === "online").length
  const busy = workers.reduce((n, w) => n + w.activeLeases, 0)
  const slots = workers.reduce((n, w) => n + w.slots, 0)
  const workersSummary = `workers ${online}/${workers.length} online, ${busy}/${slots} busy`
  const totals = fitItems(
    [
      ...(l.workersCollapsed ? [workersSummary] : []),
      `${t.events} events (last #${view.lastSeq})`,
      `${t.inputTokens} in / ${t.outputTokens} out${t.cachedTokens > 0 ? ` / ${t.cachedTokens} cached` : ""} tokens`,
      ...(cost === "" ? [] : [`est. ${cost}`]),
      ...(t.reservationsDenied > 0 ? [`${t.reservationsDenied} budget refusals`] : []),
      `${t.modelCalls} model calls`,
      ...(t.pacingAdmitted + t.pacingWaits > 0
        ? [`pacing: ${t.pacingAdmitted} go, ${t.pacingWaits} wait`]
        : []),
    ],
    columns,
    " · ",
  )

  const counts = [
    c.running > 0 ? `${c.running} running` : "",
    c.leased > 0 ? `${c.leased} assigned` : "",
    c.queued > 0 ? `${c.queued} queued` : "",
    `${c.succeeded} succeeded`,
    `${c.failed} failed`,
    c.cancelled > 0 ? `${c.cancelled} cancelled` : "",
    c.rejected > 0 ? `${c.rejected} rejected` : "",
  ].filter((s) => s !== "")
  const taskWidth = l.sideBySide ? columns - l.workersWidth : columns
  const taskInner = taskWidth - (l.bordered ? 4 : 0)
  const workerInner = (l.sideBySide ? l.workersWidth : columns) - (l.bordered ? 4 : 0)
  const hidden = view.tasks.size - tasks.length
  const approval = c.proposed > 0 ? `(${c.proposed} waiting for approval) ` : ""
  const more = hidden > 0 ? ` · ${hidden} more` : ""
  const countsShown = fitItems(
    counts,
    taskInner - cells(`${icons.tasks}Tasks ${approval}`) - cells(more) - 8,
    ", ",
  )

  const workersPanel = (
    <Panel
      bordered={l.bordered}
      width={l.sideBySide ? l.workersWidth : columns}
      rows={l.workerRows}
      title={
        <>
          {icons.workers}Workers{" "}
          <Text dimColor bold={false}>
            ({online} of {workers.length} online
            {workers.length > l.workerRows ? `, ${l.workerRows} shown` : ""})
          </Text>
        </>
      }
    >
      {workers.length === 0 && <Text dimColor>none in this project</Text>}
      {workers.slice(0, l.workerRows).map((w) => (
        <Box key={w.id} height={1} width={workerInner}>
          <WorkerRow w={w} connection={view.connections.get(w.id)} cols={l.worker} />
        </Box>
      ))}
    </Panel>
  )
  const tasksPanel = (
    <Panel
      bordered={l.bordered}
      focused={panel === "tasks"}
      width={taskWidth}
      rows={l.taskRows}
      title={
        <>
          {icons.tasks}Tasks {approval !== "" && <Text color="magenta">{approval}</Text>}
          <Text dimColor bold={false}>
            ({countsShown.kept.join(", ")}
            {countsShown.dropped ? ", …" : ""}
            {more})
          </Text>
        </>
      }
    >
      {tasks.length === 0 && <Text dimColor>none yet</Text>}
      {tasks.map((task, i) => (
        <Box key={task.id} height={1} width={taskInner}>
          <TaskRow
            t={task}
            selected={panel === "tasks" && i === cursorT}
            width={taskInner}
            cols={l.task}
          />
        </Box>
      ))}
    </Panel>
  )
  const waiting = frozen === null ? 0 : view.feed.length - frozen.length

  return wrap(
    <>
      {header}
      {l.totals && (
        <Text dimColor wrap="truncate-end">
          {totals.kept.join(" · ")}
          {totals.dropped ? " …" : ""}
        </Text>
      )}
      {l.sideBySide ? (
        <Box>
          {workersPanel}
          {tasksPanel}
        </Box>
      ) : (
        <>
          {!l.workersCollapsed && <Box marginTop={l.gap ? 1 : 0}>{workersPanel}</Box>}
          <Box marginTop={l.gap ? 1 : 0}>{tasksPanel}</Box>
        </>
      )}
      <Box marginTop={l.gap ? 1 : 0}>
        <Panel
          bordered={l.bordered}
          focused={panel === "events"}
          width={columns}
          rows={l.feedRows}
          title={
            <>
              {icons.events}Events{" "}
              <Text dimColor bold={false}>
                ({topic}
                {frozen === null ? "" : `, paused, ${waiting} newer waiting`})
              </Text>
            </>
          }
        >
          {feed.length === 0 && <Text dimColor>nothing yet</Text>}
          {feed.map((e) => (
            <Box key={e.seq} height={1} width={l.inner}>
              <EventRow
                l={e}
                selected={panel === "events" && selectedEvent?.seq === e.seq && frozen !== null}
                width={l.inner}
                cols={l.event}
              />
            </Box>
          ))}
        </Panel>
      </Box>
      <Box flexGrow={1} />
      <Hints
        width={columns}
        items={[
          "q quit",
          "tab panel",
          "↑↓ select",
          "enter details",
          `space ${frozen === null ? "pause" : "resume"}`,
          "f filter",
        ]}
      />
    </>,
  )
}
