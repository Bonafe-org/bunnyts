/** Sends a person's message to the project, to chosen members or about a task. */
import {
  Autocomplete,
  Button,
  Description,
  Form,
  Label,
  ListBox,
  SearchField,
  Tag,
  TagGroup,
  TextArea,
  TextField,
  useFilter,
} from "@heroui/react"
import { Segment } from "@heroui-pro/react/segment"
import { type FormEvent, useEffect, useRef, useState } from "react"
import type { Member, PanelClient, Recipient } from "../client.ts"
import { refusal } from "./format.ts"

const MAX_CHARS = 4000

/** Picks members the way a mail client picks recipients: search, add, remove. */
function MemberPicker({
  members,
  selected,
  onChange,
}: {
  readonly members: readonly Member[]
  readonly selected: readonly string[]
  readonly onChange: (actorIds: string[]) => void
}) {
  const { contains } = useFilter({ sensitivity: "base" })
  return (
    <Autocomplete
      fullWidth
      selectionMode="multiple"
      placeholder="Choose members"
      value={[...selected]}
      onChange={(keys) => onChange(keys.map(String))}
    >
      <Label>To</Label>
      <Autocomplete.Trigger>
        <Autocomplete.Value>
          {({ defaultChildren, isPlaceholder }) =>
            isPlaceholder || selected.length === 0 ? (
              defaultChildren
            ) : (
              <TagGroup
                aria-label="Chosen members"
                size="sm"
                onRemove={(removed) => onChange(selected.filter((id) => !removed.has(id)))}
              >
                <TagGroup.List>
                  {selected.map((id) => (
                    <Tag key={id} id={id}>
                      {members.find((m) => m.actorId === id)?.name ?? id}
                    </Tag>
                  ))}
                </TagGroup.List>
              </TagGroup>
            )
          }
        </Autocomplete.Value>
        <Autocomplete.ClearButton />
        <Autocomplete.Indicator />
      </Autocomplete.Trigger>
      <Autocomplete.Popover>
        <Autocomplete.Filter filter={contains}>
          <SearchField autoFocus aria-label="Search members" name="member-search">
            <SearchField.Group>
              <SearchField.SearchIcon />
              <SearchField.Input placeholder="Search by name" />
              <SearchField.ClearButton />
            </SearchField.Group>
          </SearchField>
          <ListBox aria-label="Members of the project">
            {members.map((member) => (
              <ListBox.Item
                key={member.actorId}
                id={member.actorId}
                textValue={`${member.name} ${member.kind}`}
              >
                <span className="truncate">{member.name}</span>
                <span className="ml-2 text-xs text-muted">
                  {member.kind} · {member.role}
                </span>
                <ListBox.ItemIndicator />
              </ListBox.Item>
            ))}
          </ListBox>
        </Autocomplete.Filter>
      </Autocomplete.Popover>
    </Autocomplete>
  )
}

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
  const [members, setMembers] = useState<readonly Member[] | null>(null)
  const [membersProblem, setMembersProblem] = useState<string>()
  const [selected, setSelected] = useState<readonly string[]>([])
  const [notice, setNotice] = useState<{ ok: boolean; text: string }>()
  const [pending, setPending] = useState(false)
  // One id per message and recipient, kept across retries so a lost answer cannot
  // store it twice.
  const messageIds = useRef(new Map<string, string>())

  // The list is read when someone first asks to choose, not for every viewer.
  const wantsMembers = taskId === undefined && target === "actor"
  useEffect(() => {
    if (!wantsMembers) return
    const abort = new AbortController()
    setMembersProblem(undefined)
    client.members(projectId, abort.signal).then(
      (list) => setMembers(list),
      (err: unknown) => {
        if (!abort.signal.aborted) setMembersProblem(refusal(err))
      },
    )
    return () => abort.abort()
  }, [wantsMembers, client, projectId])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const text = String(new FormData(form).get("text") ?? "")
    if (text.trim() === "") return setNotice({ ok: false, text: "Write a message first." })
    // Each recipient gets a message of their own: that is what Warren stores.
    const recipients: { key: string; to: Recipient }[] =
      taskId !== undefined
        ? [{ key: `task:${taskId}`, to: { kind: "task", taskId } }]
        : target === "actor"
          ? selected.map((actorId) => ({ key: actorId, to: { kind: "actor", actorId } }))
          : [{ key: "project", to: { kind: "project" } }]
    if (recipients.length === 0) {
      return setNotice({ ok: false, text: "Choose at least one member." })
    }
    setPending(true)
    const failed: string[] = []
    let problem = ""
    for (const { key, to } of recipients) {
      let id = messageIds.current.get(key)
      if (id === undefined) {
        id = crypto.randomUUID()
        messageIds.current.set(key, id)
      }
      try {
        await client.sendMessage(projectId, { id, to, text })
        messageIds.current.delete(key)
      } catch (err) {
        failed.push(key)
        problem = refusal(err)
      }
    }
    setPending(false)
    if (failed.length === 0) {
      form.reset()
      setSelected([])
      return setNotice({
        ok: true,
        text:
          recipients.length === 1
            ? "Sent. It is in the event list, in your name."
            : `Sent to ${recipients.length} members. Each is in the event list, in your name.`,
      })
    }
    // Keep only those not reached, so sending again does not repeat the others.
    if (target === "actor" && taskId === undefined) setSelected(failed)
    setNotice({
      ok: false,
      text:
        recipients.length === 1
          ? problem
          : `${recipients.length - failed.length} of ${recipients.length} sent. ${problem} Those not reached are still chosen.`,
    })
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
          <Segment.Item id="actor">Chosen members</Segment.Item>
        </Segment>
      )}
      {wantsMembers && members !== null && (
        <MemberPicker members={members} selected={selected} onChange={setSelected} />
      )}
      {wantsMembers && members === null && (
        <p role={membersProblem === undefined ? "status" : "alert"} className="text-sm text-muted">
          {membersProblem ?? "Reading the members…"}
        </p>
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
