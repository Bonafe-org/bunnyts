/** Sends a person's message to the project, a member or a task. */
import { Button, Description, Form, Input, Label, TextArea, TextField } from "@heroui/react"
import { Segment } from "@heroui-pro/react/segment"
import { type FormEvent, useRef, useState } from "react"
import type { PanelClient, Recipient } from "../client.ts"
import { refusal } from "./format.ts"

const MAX_CHARS = 4000

export function MessageBox({
  client,
  projectId,
  taskId,
}: {
  readonly client: PanelClient
  readonly projectId: string
  /** Fixes the recipient to this task. Without it the sender chooses. */
  readonly taskId?: string
}) {
  const [target, setTarget] = useState<"project" | "actor">("project")
  const [notice, setNotice] = useState<{ ok: boolean; text: string }>()
  const [pending, setPending] = useState(false)
  // One id per message, kept across retries so a lost answer cannot store it twice.
  const messageId = useRef<string | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const text = String(data.get("text") ?? "")
    if (text.trim() === "") return setNotice({ ok: false, text: "Write a message first." })
    let to: Recipient
    if (taskId !== undefined) to = { kind: "task", taskId }
    else if (target === "actor") {
      to = { kind: "actor", actorId: String(data.get("actor") ?? "").trim() }
    } else to = { kind: "project" }
    messageId.current ??= crypto.randomUUID()
    setPending(true)
    try {
      await client.sendMessage(projectId, { id: messageId.current, to, text })
      messageId.current = null
      form.reset()
      setNotice({ ok: true, text: "Sent. It is in the event list, in your name." })
    } catch (err) {
      setNotice({ ok: false, text: refusal(err) })
    } finally {
      setPending(false)
    }
  }

  return (
    <Form className="flex flex-col gap-3" onSubmit={submit}>
      {taskId === undefined && (
        <Segment
          aria-label="Who the message is for"
          size="sm"
          selectedKey={target}
          onSelectionChange={(key) => setTarget(key === "actor" ? "actor" : "project")}
        >
          <Segment.Item id="project">Everyone</Segment.Item>
          <Segment.Item id="actor">One member</Segment.Item>
        </Segment>
      )}
      {taskId === undefined && target === "actor" && (
        <TextField name="actor" isRequired>
          <Label>Member id</Label>
          <Input autoComplete="off" spellCheck={false} />
        </TextField>
      )}
      <TextField name="text" isRequired>
        <Label>{taskId === undefined ? "Message" : "Message about this task"}</Label>
        <TextArea rows={3} maxLength={MAX_CHARS} />
        <Description>
          Recorded as a human intervention. Every member of the project can read it.
        </Description>
      </TextField>
      {notice !== undefined && (
        <p
          role={notice.ok ? "status" : "alert"}
          className={`text-sm ${notice.ok ? "text-success" : "text-danger"}`}
        >
          {notice.text}
        </p>
      )}
      <Button type="submit" variant="secondary" isPending={pending} className="self-start">
        Send message
      </Button>
    </Form>
  )
}
