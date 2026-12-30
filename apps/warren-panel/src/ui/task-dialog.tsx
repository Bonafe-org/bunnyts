/** One task: its attempts and timeline, and what a person may do to it. */
import { Button, Chip, Input, Label, Modal, Separator, TextField } from "@heroui/react"
import type { TaskRecord } from "bunny-warren-watch/api"
import type { TaskView } from "bunny-warren-watch/state"
import { type UIEvent, useEffect, useState } from "react"
import type { PanelClient } from "../client.ts"
import { clock, refusal, shortId, STATE_COLOR, TONE_CLASS } from "./format.ts"
import { MessageBox } from "./message-box.tsx"

type Verdict = "approve" | "reject" | "cancel"

const ACTIVE = new Set(["queued", "leased", "running"])

/** The stored input, which a person reads to the end before approving it. */
function TaskInput({
  client,
  projectId,
  taskId,
  onRead,
}: {
  readonly client: PanelClient
  readonly projectId: string
  readonly taskId: string
  readonly onRead: () => void
}) {
  const [task, setTask] = useState<TaskRecord>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    let current = true
    client.task(projectId, taskId).then(
      (loaded) => current && setTask(loaded),
      (err: unknown) => current && setError(refusal(err)),
    )
    return () => {
      current = false
    }
  }, [client, projectId, taskId])

  function atEnd(element: HTMLElement): boolean {
    return element.scrollTop + element.clientHeight >= element.scrollHeight - 2
  }

  if (error !== undefined) {
    return (
      <p role="alert" className="text-sm text-danger">
        {error}
      </p>
    )
  }
  if (task === undefined) return <p className="text-sm text-muted">Loading the input…</p>
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted">
        This is exactly what a worker would be given. Read it to the end to enable approval.
      </p>
      <pre
        tabIndex={0}
        aria-label="Task input"
        className="max-h-64 overflow-auto rounded-xl bg-surface-secondary p-3 font-mono text-xs whitespace-pre-wrap break-words"
        ref={(element) => {
          // An input that fits has been on screen in full already.
          if (element !== null && atEnd(element)) onRead()
        }}
        onScroll={(event: UIEvent<HTMLPreElement>) => {
          if (atEnd(event.currentTarget)) onRead()
        }}
      >
        {JSON.stringify(
          {
            kind: task.kind,
            requiredLabels: task.requiredLabels,
            maxAttempts: task.maxAttempts,
            input: task.input,
          },
          null,
          2,
        )}
      </pre>
    </div>
  )
}

export function TaskDialog({
  client,
  projectId,
  task,
  onClose,
}: {
  readonly client: PanelClient
  readonly projectId: string
  readonly task: TaskView
  readonly onClose: () => void
}) {
  const [inputRead, setInputRead] = useState(false)
  const [asked, setAsked] = useState<Verdict | null>(null)
  const [note, setNote] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()

  async function act(verdict: Verdict) {
    // The first press asks; only the second one acts.
    if (asked !== verdict) return setAsked(verdict)
    setPending(true)
    try {
      if (verdict === "cancel") await client.cancel(projectId, task.id)
      else await client.decide(projectId, task.id, verdict, note.trim())
      setError(undefined)
      setAsked(null)
    } catch (err) {
      setError(refusal(err))
    } finally {
      setPending(false)
    }
  }

  const proposed = task.state === "proposed"
  return (
    <Modal.Backdrop isOpen onOpenChange={(open) => !open && onClose()}>
      <Modal.Container size="lg" scroll="inside">
        <Modal.Dialog aria-label={`Task ${shortId(task.id)}`}>
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading className="flex items-center gap-2">
              <span className="font-mono">{task.kind}</span>
              <Chip size="sm" color={STATE_COLOR[task.state]}>
                {task.state}
              </Chip>
            </Modal.Heading>
          </Modal.Header>
          <Modal.Body className="flex flex-col gap-5">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted">Id</dt>
              <dd className="font-mono break-all">{task.id}</dd>
              <dt className="text-muted">Created</dt>
              <dd>
                {clock(task.createdAt)} by {task.createdBy ?? "?"}
              </dd>
              <dt className="text-muted">Attempt</dt>
              <dd>
                {task.attempt}
                {task.workerId !== null && `, worker ${shortId(task.workerId)}`}
              </dd>
              <dt className="text-muted">Tokens</dt>
              <dd>
                {task.inputTokens} in / {task.outputTokens} out
              </dd>
              {task.decision !== null && (
                <>
                  <dt className="text-muted">Decision</dt>
                  <dd>
                    {task.decision.verdict} by {task.decision.by}
                    {task.decision.note !== null && `: ${task.decision.note}`}
                  </dd>
                </>
              )}
              {task.error !== null && (
                <>
                  <dt className="text-muted">Error</dt>
                  <dd className="text-danger">{task.error}</dd>
                </>
              )}
            </dl>

            {proposed && (
              <section className="flex flex-col gap-3">
                <h3 className="text-sm font-medium">Waiting for a person</h3>
                <TaskInput
                  client={client}
                  projectId={projectId}
                  taskId={task.id}
                  onRead={() => setInputRead(true)}
                />
                <TextField value={note} onChange={setNote} maxLength={500}>
                  <Label>Note (optional)</Label>
                  <Input autoComplete="off" />
                </TextField>
              </section>
            )}

            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">Timeline</h3>
              <ol className="flex flex-col gap-1 text-sm">
                {task.timeline.map((line) => (
                  <li key={line.seq} className="flex gap-2">
                    <span className="shrink-0 font-mono text-xs text-muted">
                      {clock(line.time)}
                    </span>
                    <span className={TONE_CLASS[line.tone]}>{line.text}</span>
                    {line.byPerson && (
                      <Chip size="sm" color="warning" className="shrink-0">
                        person
                      </Chip>
                    )}
                  </li>
                ))}
              </ol>
            </section>

            <Separator />
            <MessageBox client={client} projectId={projectId} taskId={task.id} />
            {error !== undefined && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
          </Modal.Body>
          <Modal.Footer>
            {proposed && (
              <>
                <Button
                  variant="danger-soft"
                  isPending={pending && asked === "reject"}
                  onPress={() => act("reject")}
                >
                  {asked === "reject" ? "Confirm: reject" : "Reject"}
                </Button>
                <Button
                  isDisabled={!inputRead}
                  isPending={pending && asked === "approve"}
                  onPress={() => act("approve")}
                >
                  {asked === "approve" ? "Confirm: approve and run" : "Approve"}
                </Button>
              </>
            )}
            {ACTIVE.has(task.state) && !task.cancelRequested && (
              <Button
                variant="danger-soft"
                isPending={pending && asked === "cancel"}
                onPress={() => act("cancel")}
              >
                {asked === "cancel" ? "Confirm: cancel the task" : "Cancel task"}
              </Button>
            )}
            <Button variant="tertiary" onPress={onClose}>
              Close
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  )
}
