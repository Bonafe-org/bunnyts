import { StrictMode, useActionState, useEffect, useState } from "react"
import { createRoot } from "react-dom/client"
import { safeParse } from "valibot"
import { NewNote, type Note } from "../src/contracts.ts"
import {
  type Client,
  REMOTE_URL,
  createClient,
  isApiError,
  localConnection,
  toMessage,
} from "./api.ts"

/** Asks for the access key of a remote API. Replace it with your own sign-in. */
function Connect({ url, onConnect }: { url: string; onConnect: (client: Client) => void }) {
  const [error, submit, pending] = useActionState(async (_: string, form: FormData) => {
    const client = createClient({ url, token: String(form.get("token")) })
    try {
      await client.notes.list()
    } catch (e) {
      return toMessage(e)
    }
    onConnect(client)
    return ""
  }, "")
  const [unreachable, setUnreachable] = useState(false)
  useEffect(() => {
    // Without a key the API refuses, which is an answer. Anything else means it can't be reached.
    createClient({ url, token: "" })
      .notes.list()
      .catch((e) => setUnreachable(!isApiError(e)))
  }, [url])

  return (
    <>
      <h1>Connect</h1>
      {unreachable && <p role="alert">Can't reach {url}</p>}
      <form action={submit}>
        <label>
          Access key
          <input name="token" type="password" required />
        </label>
        <button type="submit" disabled={pending}>
          Connect
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
    </>
  )
}

function Notes({ client }: { client: Client }) {
  const [notes, setNotes] = useState<readonly Note[]>([])
  const [loadError, setLoadError] = useState("")
  useEffect(() => {
    client.notes.list().then(setNotes, (e) => setLoadError(toMessage(e)))
  }, [client])

  const [failed, add, pending] = useActionState(
    async (_: { title: string; error: string }, form: FormData) => {
      // React clears the form after each submit, so hand a rejected title back.
      const title = String(form.get("title"))
      const input = safeParse(NewNote, { title })
      if (!input.success) return { title, error: input.issues[0].message }
      try {
        const note = await client.notes.create({ body: input.output })
        setNotes((current) => [note, ...current])
        return { title: "", error: "" }
      } catch (e) {
        return { title, error: toMessage(e) }
      }
    },
    { title: "", error: "" },
  )
  const error = failed.error || loadError

  return (
    <>
      <h1>Notes</h1>
      <form action={add}>
        <label>
          Title
          <input name="title" defaultValue={failed.title} required maxLength={80} />
        </label>
        <button type="submit" disabled={pending}>
          Add
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      <ul>
        {notes.map((note) => (
          <li key={note.id}>{note.title}</li>
        ))}
      </ul>
    </>
  )
}

function App() {
  const [client, setClient] = useState<Client>()
  const [error, setError] = useState("")
  useEffect(() => {
    if (REMOTE_URL) return
    localConnection().then(
      (connection) => setClient(() => createClient(connection)),
      (e) => setError(toMessage(e)),
    )
  }, [])

  if (client) return <Notes client={client} />
  if (REMOTE_URL) return <Connect url={REMOTE_URL} onConnect={(c) => setClient(() => c)} />
  return error ? <p role="alert">{error}</p> : null
}

const root = document.getElementById("root")
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
