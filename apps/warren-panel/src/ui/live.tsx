/** The running view of one project: totals, workers, tasks and events as they happen. */
import { Card, Chip, ProgressBar, ScrollShadow } from "@heroui/react"
import { EmptyState } from "@heroui-pro/react/empty-state"
import { KPI } from "@heroui-pro/react/kpi"
import { KPIGroup } from "@heroui-pro/react/kpi-group"
import { Segment } from "@heroui-pro/react/segment"
import {
  detailLines,
  type FeedLine,
  money,
  taskCounts,
  type TaskView,
  visibleTasks,
} from "bunny-warren-watch/state"
import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import type { PanelClient } from "../client.ts"
import { INITIAL_SNAPSHOT, Session, type SessionStatus, type Snapshot } from "../session.ts"
import { clock, shortId, STATE_COLOR, TONE_CLASS } from "./format.ts"
import { MessageBox } from "./message-box.tsx"
import { TaskDialog } from "./task-dialog.tsx"

const TASK_ROWS = 50
const EVENT_ROWS = 200

type Filter = "all" | "person" | "task" | "worker" | "pacing"

function statusChip(status: SessionStatus) {
  switch (status.kind) {
    case "live":
      return { color: "success" as const, text: "Live" }
    case "connecting":
      return { color: "default" as const, text: "Connecting" }
    case "catching_up":
      return { color: "accent" as const, text: `Reading history (${status.events} events)` }
    case "retrying":
      return {
        color: "warning" as const,
        text: `${status.reason}; trying again in ${status.inSeconds} s`,
      }
    case "stopped":
      return { color: "danger" as const, text: `Stopped: ${status.reason}` }
  }
}

function TaskRow({ task, onOpen }: { readonly task: TaskView; readonly onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full flex-col gap-1.5 rounded-xl px-3 py-2 text-left hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-accent"
      >
        <span className="flex items-center gap-2">
          <Chip size="sm" color={STATE_COLOR[task.state]}>
            {task.state}
          </Chip>
          <span className="truncate font-mono text-sm">{task.kind}</span>
          <span className="ml-auto shrink-0 font-mono text-xs text-muted">
            {shortId(task.id)} · attempt {task.attempt}
          </span>
        </span>
        {task.state === "running" && (
          <ProgressBar
            aria-label="Progress"
            size="sm"
            {...(task.percent === null ? { isIndeterminate: true } : { value: task.percent })}
          >
            <ProgressBar.Track>
              <ProgressBar.Fill />
            </ProgressBar.Track>
          </ProgressBar>
        )}
        {(task.message ?? task.error) !== null && (
          <span
            className={`truncate text-xs ${task.error === null ? "text-muted" : "text-danger"}`}
          >
            {task.error ?? task.message}
          </span>
        )}
      </button>
    </li>
  )
}

function EventRow({ line }: { readonly line: FeedLine }) {
  return (
    <li>
      <details className="rounded-lg px-2 py-1 open:bg-surface-secondary">
        <summary className="flex cursor-pointer list-none items-baseline gap-2 text-sm">
          <span className="shrink-0 font-mono text-xs text-muted">
            {clock(line.time)} #{line.seq}
          </span>
          {line.byPerson && (
            <Chip size="sm" color="warning" className="shrink-0">
              person
            </Chip>
          )}
          <span className={`min-w-0 flex-1 truncate ${TONE_CLASS[line.tone]}`}>{line.text}</span>
          <span className="hidden shrink-0 text-xs text-muted sm:inline">{line.actor}</span>
        </summary>
        <pre className="mt-2 overflow-x-auto font-mono text-xs text-muted">
          {detailLines(line).join("\n")}
        </pre>
      </details>
    </li>
  )
}

const subscribeToNothing = (): (() => void) => () => {}
const beforeStart = (): Snapshot => INITIAL_SNAPSHOT

export function LiveView({
  client,
  projectId,
}: {
  readonly client: PanelClient
  readonly projectId: string
}) {
  // One session per mount, made by the effect that also ends it. A session cannot be
  // restarted once stopped, and React may run an effect, undo it and run it again.
  const [session, setSession] = useState<Session | null>(null)
  useEffect(() => {
    const next = new Session({ client, projectId })
    setSession(next)
    void next.start()
    return () => next[Symbol.dispose]()
  }, [client, projectId])
  const { status, view, workers } = useSyncExternalStore(
    session?.subscribe ?? subscribeToNothing,
    session?.getSnapshot ?? beforeStart,
  )

  const [openTask, setOpenTask] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>("all")

  const counts = taskCounts(view)
  const tasks = visibleTasks(view, TASK_ROWS)
  const events = useMemo(() => {
    const shown = view.feed.filter((line) =>
      filter === "all" ? true : filter === "person" ? line.byPerson : line.topic === filter,
    )
    return shown.slice(-EVENT_ROWS).reverse()
  }, [view.feed, filter])
  const cost = Object.entries(view.totals.costMicros)
    .map(([currency, micros]) => money(micros, currency))
    .join(" + ")
  const chip = statusChip(status)
  const shownTask = openTask === null ? undefined : view.tasks.get(openTask)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2" role="status">
        <Chip color={chip.color}>{chip.text}</Chip>
        <span className="text-sm text-muted">{view.totals.events} events read</span>
      </div>

      <KPIGroup>
        <KPI>
          <KPI.Header>
            <KPI.Title>Waiting for approval</KPI.Title>
          </KPI.Header>
          <KPI.Content>
            <KPI.Value value={counts.proposed} />
          </KPI.Content>
        </KPI>
        <KPIGroup.Separator />
        <KPI>
          <KPI.Header>
            <KPI.Title>Running</KPI.Title>
          </KPI.Header>
          <KPI.Content>
            <KPI.Value value={counts.running + counts.leased} />
          </KPI.Content>
        </KPI>
        <KPIGroup.Separator />
        <KPI>
          <KPI.Header>
            <KPI.Title>Model calls</KPI.Title>
          </KPI.Header>
          <KPI.Content>
            <KPI.Value value={view.totals.modelCalls} />
          </KPI.Content>
          <KPI.Footer>
            <span className="text-xs text-muted">
              {cost === "" ? "no cost recorded" : `about ${cost}, an estimate`}
            </span>
          </KPI.Footer>
        </KPI>
        <KPIGroup.Separator />
        <KPI>
          <KPI.Header>
            <KPI.Title>Told to wait</KPI.Title>
          </KPI.Header>
          <KPI.Content>
            <KPI.Value value={view.totals.pacingWaits} />
          </KPI.Content>
        </KPI>
      </KPIGroup>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <Card.Header>
            <Card.Title>Tasks</Card.Title>
            <Card.Description>Those waiting for a person come first.</Card.Description>
          </Card.Header>
          <Card.Content>
            {tasks.length === 0 ? (
              <EmptyState size="sm">
                <EmptyState.Header>
                  <EmptyState.Title>No tasks yet</EmptyState.Title>
                  <EmptyState.Description>
                    They appear here as soon as one is created.
                  </EmptyState.Description>
                </EmptyState.Header>
              </EmptyState>
            ) : (
              <ScrollShadow className="max-h-96 overflow-y-auto">
                <ul className="flex flex-col gap-1">
                  {tasks.map((task) => (
                    <TaskRow key={task.id} task={task} onOpen={() => setOpenTask(task.id)} />
                  ))}
                </ul>
              </ScrollShadow>
            )}
          </Card.Content>
        </Card>

        <Card>
          <Card.Header>
            <Card.Title>Workers</Card.Title>
            <Card.Description>Machines that can serve this project.</Card.Description>
          </Card.Header>
          <Card.Content>
            {workers.length === 0 ? (
              <EmptyState size="sm">
                <EmptyState.Header>
                  <EmptyState.Title>No workers</EmptyState.Title>
                  <EmptyState.Description>
                    Tasks wait in the queue until one connects.
                  </EmptyState.Description>
                </EmptyState.Header>
              </EmptyState>
            ) : (
              <ul className="flex flex-col gap-2">
                {workers.map((worker) => (
                  <li key={worker.id} className="flex items-center gap-2 text-sm">
                    <Chip size="sm" color={worker.status === "online" ? "success" : "default"}>
                      {worker.status}
                    </Chip>
                    <span className="truncate">{worker.name}</span>
                    <span className="ml-auto shrink-0 font-mono text-xs text-muted">
                      {worker.activeLeases}/{worker.slots} busy
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card.Content>
        </Card>
      </div>

      <Card>
        <Card.Header className="flex-row flex-wrap items-center justify-between gap-3">
          <Card.Title>Events</Card.Title>
          <Segment
            aria-label="Which events to show"
            size="sm"
            selectedKey={filter}
            onSelectionChange={(key) => setFilter(key as Filter)}
          >
            <Segment.Item id="all">All</Segment.Item>
            <Segment.Item id="person">By a person</Segment.Item>
            <Segment.Item id="task">Tasks</Segment.Item>
            <Segment.Item id="worker">Workers</Segment.Item>
            <Segment.Item id="pacing">Pacing</Segment.Item>
          </Segment>
        </Card.Header>
        <Card.Content>
          {events.length === 0 ? (
            <p className="text-sm text-muted">Nothing to show.</p>
          ) : (
            <ScrollShadow className="max-h-[28rem] overflow-y-auto">
              <ol className="flex flex-col gap-0.5">
                {events.map((line) => (
                  <EventRow key={line.seq} line={line} />
                ))}
              </ol>
            </ScrollShadow>
          )}
        </Card.Content>
      </Card>

      <Card>
        <Card.Header>
          <Card.Title>Send a message</Card.Title>
          <Card.Description>
            Needs a person's token with write access to the project.
          </Card.Description>
        </Card.Header>
        <Card.Content>
          <MessageBox client={client} projectId={projectId} />
        </Card.Content>
      </Card>

      {shownTask !== undefined && (
        <TaskDialog
          key={shownTask.id}
          client={client}
          projectId={projectId}
          task={shownTask}
          onClose={() => setOpenTask(null)}
        />
      )}
    </div>
  )
}
