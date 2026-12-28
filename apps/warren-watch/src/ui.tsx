import { Box, Text, useApp, useInput, useWindowSize } from "ink"
import { useEffect, useState } from "react"
import type { WorkerView } from "./client.ts"
import type { Status } from "./feed.ts"
import {
  type AttemptView,
  detailLines,
  type FeedLine,
  money,
  taskCounts,
  type TaskView,
  type Tone,
  type Topic,
  type ViewState,
  visibleTasks,
} from "./state.ts"

export interface Snapshot {
  readonly view: ViewState
  readonly workers: readonly WorkerView[]
  readonly status: Status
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

const STATE_COLOR: Record<TaskView["state"], string> = {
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
const pad = (text: string, width: number): string =>
  text.length > width ? `${text.slice(0, Math.max(0, width - 1))}…` : text.padEnd(width)
const fit = (text: string, width: number): string => pad(text, Math.max(1, width)).trimEnd()
const tail = (id: string | null): string => (id === null ? "------" : id.slice(-6))

function seconds(from: string | null, to: string | null): string {
  if (from === null || to === null) return ""
  const ms = new Date(to).getTime() - new Date(from).getTime()
  if (!Number.isFinite(ms) || ms < 0) return ""
  return ms < 10_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 1000)} s`
}

function StatusLine({ status }: { status: Status }) {
  switch (status.kind) {
    case "live":
      return <Text color="green">● live</Text>
    case "catching_up":
      return <Text color="cyan">◌ reading history ({status.events} events)</Text>
    case "retrying":
      return (
        <Text color="yellow">
          ◌ {status.reason}; trying again in {status.inSeconds} s
        </Text>
      )
    case "stopped":
      return <Text color="red">■ stopped: {status.reason}</Text>
  }
}

function Workers({
  workers,
  rows,
  connections,
}: {
  workers: readonly WorkerView[]
  rows: number
  connections: ViewState["connections"]
}) {
  const last = (id: string): string => {
    const c = connections.get(id)
    if (c === undefined) return ""
    return c.online ? ` · connected ${clock(c.at)}` : ` · left ${clock(c.at)} (${c.reason ?? "?"})`
  }
  const online = workers.filter((w) => w.status === "online").length
  return (
    <Box flexDirection="column">
      <Text bold>
        Workers{" "}
        <Text dimColor>
          ({online} of {workers.length} online)
        </Text>
      </Text>
      {workers.length === 0 && <Text dimColor> none in this project</Text>}
      {workers.slice(0, rows).map((w) => (
        <Text key={w.id} wrap="truncate-end">
          <Text color={w.status === "online" ? "green" : "gray"}>
            {w.status === "online" ? " ● " : " ○ "}
          </Text>
          <Text dimColor>{tail(w.id)}</Text> {pad(w.name, 22)}{" "}
          <Text dimColor>
            {w.activeLeases}/{w.slots} busy · seen {clock(w.lastSeenAt)} {w.labels.join(",")}
            {last(w.id)}
          </Text>
        </Text>
      ))}
      {workers.length > rows && <Text dimColor> … {workers.length - rows} more</Text>}
    </Box>
  )
}

function TaskRow({ t, selected, width }: { t: TaskView; selected: boolean; width: number }) {
  const detail =
    t.state === "failed"
      ? (t.error ?? "")
      : `${t.percent === null ? "" : `${Math.round(t.percent)}% `}${t.message ?? ""}`
  const tokens = t.inputTokens + t.outputTokens
  return (
    <Text inverse={selected}>
      {selected ? ">" : " "}
      <Text dimColor>{tail(t.id)}</Text> {pad(t.kind, 14)}{" "}
      <Text color={STATE_COLOR[t.state]}>{pad(t.state, 9)}</Text>{" "}
      <Text dimColor>
        try {t.attempt} · worker {tail(t.workerId)} · {clock(t.updatedAt)}{" "}
      </Text>
      {t.cancelRequested && t.state !== "cancelled" && <Text color="yellow">stopping </Text>}
      {tokens > 0 && <Text dimColor>{tokens} tok </Text>}
      <Text {...color(t.state === "failed" ? "red" : null)}>{fit(detail, width - 74)}</Text>
    </Text>
  )
}

function EventRow({ l, selected, width }: { l: FeedLine; selected: boolean; width: number }) {
  return (
    <Text inverse={selected} {...color(TONE[l.tone])}>
      {selected ? ">" : " "}
      <Text dimColor>
        {clock(l.time)} #{pad(l.seq, 6)} {pad(l.actor, 15)}
      </Text>{" "}
      {fit(`${l.text}  [${l.type}]`, width - 34)}
    </Text>
  )
}

/** A scrolling window over lines, with the position shown. */
function Scroll({
  lines,
  offset,
  rows,
}: {
  lines: readonly { key: string; node: React.ReactNode }[]
  offset: number
  rows: number
}) {
  // Scrolling past the end stops at the last screenful.
  const start = Math.max(0, Math.min(offset, lines.length - rows))
  const shown = lines.slice(start, start + rows)
  return (
    <Box flexDirection="column">
      {shown.map((l) => (
        <Box key={l.key}>{l.node}</Box>
      ))}
      <Text dimColor>
        lines {lines.length === 0 ? 0 : start + 1}-{start + shown.length} of {lines.length}
      </Text>
    </Box>
  )
}

function EventDetail({
  l,
  offset,
  rows,
  width,
}: {
  l: FeedLine
  offset: number
  rows: number
  width: number
}) {
  const lines = detailLines(l).map((text, i) => ({
    key: String(i),
    node: <Text>{fit(text, width)}</Text>,
  }))
  return (
    <Box flexDirection="column">
      <Text bold>
        Event #{l.seq} <Text dimColor>{l.type}</Text>
      </Text>
      <Text {...color(TONE[l.tone])}>{fit(l.text, width)}</Text>
      <Box marginTop={1}>
        <Scroll lines={lines} offset={offset} rows={rows - 5} />
      </Box>
    </Box>
  )
}

function TaskDetail({
  t,
  offset,
  rows,
  width,
}: {
  t: TaskView
  offset: number
  rows: number
  width: number
}) {
  const lines: { key: string; node: React.ReactNode }[] = [
    { key: "h-a", node: <Text bold>Attempts</Text> },
    ...(t.attempts.length === 0
      ? [{ key: "a-none", node: <Text dimColor> not given to a worker yet</Text> }]
      : t.attempts.map((a) => ({
          key: `a-${a.number}`,
          node: (
            <Text>
              {" "}
              try {pad(String(a.number), 2)}{" "}
              <Text color={OUTCOME_COLOR[a.outcome]}>{pad(a.outcome, 14)}</Text>{" "}
              <Text dimColor>
                worker {tail(a.workerId)} · lease {tail(a.leaseId)} · assigned {clock(a.leasedAt)} ·
                started {clock(a.startedAt)} · ended {clock(a.endedAt)}
                {seconds(a.startedAt ?? a.leasedAt, a.endedAt) === ""
                  ? ""
                  : ` (${seconds(a.startedAt ?? a.leasedAt, a.endedAt)})`}{" "}
                · {a.progressUpdates} updates · {a.inputTokens + a.outputTokens} tok
                {a.pacingWaits > 0 ? ` · ${a.pacingWaits} pacing waits` : ""}
              </Text>
              {a.detail === null ? "" : ` ${fit(a.detail, Math.max(10, width - 30))}`}
            </Text>
          ),
        }))),
    { key: "h-t", node: <Text bold>Timeline ({t.timeline.length} events)</Text> },
    ...t.timeline.map((l) => ({
      key: `t-${l.seq}`,
      node: <EventRow l={l} selected={false} width={width} />,
    })),
  ]
  return (
    <Box flexDirection="column">
      <Text bold>
        Task {t.id} <Text color={STATE_COLOR[t.state]}>{t.state}</Text>
      </Text>
      <Text dimColor>
        kind {t.kind} · created {clock(t.createdAt)} by {t.createdBy ?? "?"} · attempt {t.attempt} ·{" "}
        {t.inputTokens} in / {t.outputTokens} out tokens
        {t.cancelRequested ? " · cancellation requested" : ""}
      </Text>
      <Text dimColor>correlation {t.correlationId ?? "?"}</Text>
      {t.error !== null && <Text color="red">{fit(t.error, width)}</Text>}
      <Box marginTop={1}>
        <Scroll lines={lines} offset={offset} rows={rows - 8} />
      </Box>
    </Box>
  )
}

type Detail = { kind: "event"; seq: string } | { kind: "task"; id: string } | null

export function App({ store, title }: { store: Store; title: string }) {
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
  const workerRows = Math.min(Math.max(workers.length, 1), 4)
  const taskRows = Math.min(Math.max(view.tasks.size, 1), Math.max(3, Math.floor(rows / 3)))
  const feedRows = Math.max(3, rows - (workerRows + 2) - (taskRows + 3) - 7)
  const topic = FILTERS[filter]!
  const source = frozen ?? view.feed
  const filtered = topic === "all" ? source : source.filter((l) => l.topic === topic)
  const tasks = visibleTasks(view, taskRows)
  const cursorE = Math.min(eventCursor, Math.max(0, filtered.length - 1))
  const cursorT = Math.min(taskCursor, Math.max(0, tasks.length - 1))
  // Keep the selected event on screen: the window ends at the cursor or at the newest.
  const end = filtered.length - Math.max(0, cursorE - (feedRows - 1))
  const feed = filtered.slice(Math.max(0, end - feedRows), end)
  const selectedEvent = filtered[filtered.length - 1 - cursorE]
  const selectedTask = tasks[cursorT]

  useInput((input, key) => {
    if (input === "q" || (key.ctrl && input === "c")) return exit()
    if (detail !== null) {
      if (key.escape || key.return || key.backspace) setDetail(null)
      if (key.upArrow) setScroll((s) => Math.max(0, s - 1))
      if (key.downArrow) setScroll((s) => s + 1)
      if (key.pageUp) setScroll((s) => Math.max(0, s - 10))
      if (key.pageDown) setScroll((s) => s + 10)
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

  const header = (
    <Box justifyContent="space-between">
      <Text bold>Bunny Warren · {title}</Text>
      <StatusLine status={status} />
    </Box>
  )

  if (detail !== null) {
    const event = detail.kind === "event" ? source.find((l) => l.seq === detail.seq) : undefined
    const task = detail.kind === "task" ? view.tasks.get(detail.id) : undefined
    return (
      <Box flexDirection="column" width={columns}>
        {header}
        <Box marginTop={1} flexDirection="column">
          {event !== undefined && (
            <EventDetail l={event} offset={scroll} rows={rows - 4} width={columns} />
          )}
          {task !== undefined && (
            <TaskDetail t={task} offset={scroll} rows={rows - 4} width={columns} />
          )}
          {event === undefined && task === undefined && <Text dimColor>no longer in memory</Text>}
        </Box>
        <Text dimColor>esc back · ↑↓ pgup pgdn scroll · q quit</Text>
      </Box>
    )
  }

  const t = view.totals
  const cost = Object.entries(t.costMicros)
    .map(([currency, micros]) => money(micros, currency))
    .join(" + ")
  const c = taskCounts(view)

  return (
    <Box flexDirection="column" width={columns}>
      {header}
      <Text dimColor>
        {t.events} events (last #{view.lastSeq}) · {t.modelCalls} model calls · {t.inputTokens} in /{" "}
        {t.outputTokens} out
        {t.cachedTokens > 0 ? ` / ${t.cachedTokens} cached` : ""} tokens
        {cost === "" ? "" : ` · est. ${cost}`}
        {t.reservationsDenied > 0 ? ` · ${t.reservationsDenied} budget refusals` : ""}
        {t.pacingAdmitted + t.pacingWaits > 0
          ? ` · pacing: ${t.pacingAdmitted} go, ${t.pacingWaits} wait`
          : ""}
      </Text>
      <Box marginTop={1}>
        <Workers workers={workers} rows={workerRows} connections={view.connections} />
      </Box>
      <Box marginTop={1} flexDirection="column">
        <Text bold {...color(panel === "tasks" ? "cyan" : null)}>
          Tasks{" "}
          <Text dimColor>
            ({c.running} running, {c.leased} assigned, {c.queued} queued, {c.succeeded} succeeded,{" "}
            {c.failed} failed, {c.cancelled} cancelled)
          </Text>
        </Text>
        {tasks.length === 0 && <Text dimColor> none yet</Text>}
        {tasks.map((task, i) => (
          <TaskRow
            key={task.id}
            t={task}
            selected={panel === "tasks" && i === cursorT}
            width={columns}
          />
        ))}
        {view.tasks.size > tasks.length && (
          <Text dimColor> … {view.tasks.size - tasks.length} more</Text>
        )}
      </Box>
      <Box marginTop={1} flexDirection="column">
        <Text bold {...color(panel === "events" ? "cyan" : null)}>
          Events{" "}
          <Text dimColor>
            ({topic}
            {frozen === null ? "" : `, paused, ${view.feed.length - frozen.length} newer waiting`})
          </Text>
        </Text>
        {feed.length === 0 && <Text dimColor> nothing yet</Text>}
        {feed.map((l) => (
          <EventRow
            key={l.seq}
            l={l}
            selected={panel === "events" && selectedEvent?.seq === l.seq && frozen !== null}
            width={columns}
          />
        ))}
      </Box>
      <Box marginTop={1}>
        <Text dimColor>
          tab panel · ↑↓ select · enter details · space {frozen === null ? "pause" : "resume"} · f
          filter · q quit
        </Text>
      </Box>
    </Box>
  )
}
