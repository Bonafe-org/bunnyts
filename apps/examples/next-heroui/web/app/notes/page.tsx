import { Card } from "@heroui/react"
import { redirect } from "next/navigation"
import { isApiError } from "../../lib/api/errors.ts"
import { api } from "../../lib/api/server.ts"
import { NoteForm } from "./note-form.tsx"
import { SignOut } from "./sign-out.tsx"

/** The API decides who is signed in. A 401 goes to the login page, anything else to `error.tsx`. */
async function load() {
  try {
    const [user, notes] = await Promise.all([api.auth.me(), api.notes.list()])
    return { user, notes }
  } catch (e) {
    if (isApiError(e) && e.status === 401) return null
    throw e
  }
}

export default async function NotesPage() {
  const data = await load()
  if (!data) redirect("/")
  return (
    <>
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Notes</h1>
          <p className="text-sm text-muted">Signed in as {data.user.email}</p>
        </div>
        <SignOut />
      </header>
      <Card>
        <Card.Content>
          <NoteForm />
        </Card.Content>
      </Card>
      <ul className="flex flex-col gap-2">
        {data.notes.map((note) => (
          <li key={note.id} className="rounded-xl bg-surface px-4 py-3 shadow-surface">
            {note.title}
          </li>
        ))}
      </ul>
    </>
  )
}
