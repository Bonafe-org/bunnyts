/** The form that turns an address, a project and a token into a connection. */
import { Button, Card, Description, Form, Input, Label, TextField } from "@heroui/react"
import { type FormEvent, useState } from "react"
import { DEFAULT_WARREN_URL, PanelClient, type ProjectSummary, warrenBaseUrl } from "../client.ts"
import { CONNECT_COPY, type ConnectCopy, connectRefusal } from "../copy.ts"

export interface Connection {
  readonly client: PanelClient
  readonly project: ProjectSummary
}

export function ConnectForm({
  defaultUrl = DEFAULT_WARREN_URL,
  copy = CONNECT_COPY,
  onConnect,
}: {
  readonly defaultUrl?: string
  readonly copy?: ConnectCopy
  readonly onConnect: (connection: Connection) => void
}) {
  const [error, setError] = useState<string>()
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const base = warrenBaseUrl(String(data.get("url") ?? ""))
    if ("problem" in base) {
      return setError(copy.addressProblems[base.reason].replace("{url}", DEFAULT_WARREN_URL))
    }
    const token = String(data.get("token") ?? "").trim()
    const projectId = String(data.get("project") ?? "").trim()
    if (token === "" || projectId === "") return setError(copy.incomplete)
    setPending(true)
    try {
      const client = new PanelClient(base.url, token)
      const project = await client.project(projectId)
      // The token now lives in the client only; the field does not keep a copy.
      form.reset()
      setError(undefined)
      onConnect({ client, project })
    } catch (err) {
      setError(connectRefusal(err, copy))
    } finally {
      setPending(false)
    }
  }

  return (
    <Card>
      <Card.Header>
        <Card.Title>{copy.title}</Card.Title>
        <Card.Description>{copy.description}</Card.Description>
      </Card.Header>
      <Card.Content>
        <Form className="flex flex-col gap-4" onSubmit={submit}>
          <TextField name="url" defaultValue={defaultUrl} isRequired>
            <Label>{copy.address}</Label>
            <Input inputMode="url" autoComplete="off" spellCheck={false} />
            <Description>{copy.addressHint}</Description>
          </TextField>
          <TextField name="project" isRequired>
            <Label>{copy.project}</Label>
            <Input autoComplete="off" spellCheck={false} />
          </TextField>
          <TextField name="token" type="password" isRequired>
            <Label>{copy.token}</Label>
            <Input autoComplete="off" spellCheck={false} />
            <Description>{copy.tokenHint}</Description>
          </TextField>
          {error !== undefined && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <Button type="submit" isPending={pending} className="self-start">
            {copy.connect}
          </Button>
        </Form>
      </Card.Content>
    </Card>
  )
}
