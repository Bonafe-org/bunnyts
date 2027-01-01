/** The form that turns an address, a project and a token into a connection. */
import { Button, Card, Description, Form, Input, Label, TextField } from "@heroui/react"
import { type FormEvent, useState } from "react"
import { DEFAULT_WARREN_URL, PanelClient, type ProjectSummary, warrenBaseUrl } from "../client.ts"
import { refusal } from "./format.ts"

export interface Connection {
  readonly client: PanelClient
  readonly project: ProjectSummary
}

export function ConnectForm({
  defaultUrl = DEFAULT_WARREN_URL,
  onConnect,
}: {
  readonly defaultUrl?: string
  readonly onConnect: (connection: Connection) => void
}) {
  const [error, setError] = useState<string>()
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const base = warrenBaseUrl(String(data.get("url") ?? ""))
    if ("problem" in base) return setError(`Address: ${base.problem}.`)
    const token = String(data.get("token") ?? "").trim()
    const projectId = String(data.get("project") ?? "").trim()
    if (token === "" || projectId === "") return setError("A project id and a token are needed.")
    setPending(true)
    try {
      const client = new PanelClient(base.url, token)
      const project = await client.project(projectId)
      // The token now lives in the client only; the field does not keep a copy.
      form.reset()
      setError(undefined)
      onConnect({ client, project })
    } catch (err) {
      setError(refusal(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <Card>
      <Card.Header>
        <Card.Title>Connect to a Warren</Card.Title>
        <Card.Description>
          The token stays in this tab's memory. It is not saved, and it is sent only to the address
          below.
        </Card.Description>
      </Card.Header>
      <Card.Content>
        <Form className="flex flex-col gap-4" onSubmit={submit}>
          <TextField name="url" defaultValue={defaultUrl} isRequired>
            <Label>Warren address</Label>
            <Input inputMode="url" autoComplete="off" spellCheck={false} />
            <Description>This machine over http, anything else over https.</Description>
          </TextField>
          <TextField name="project" isRequired>
            <Label>Project id</Label>
            <Input autoComplete="off" spellCheck={false} />
          </TextField>
          <TextField name="token" type="password" isRequired>
            <Label>Token</Label>
            <Input autoComplete="off" spellCheck={false} />
            <Description>
              A reader's token is enough to watch. Approving and sending messages need a person's
              token with write access.
            </Description>
          </TextField>
          {error !== undefined && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <Button type="submit" isPending={pending} className="self-start">
            Connect
          </Button>
        </Form>
      </Card.Content>
    </Card>
  )
}
