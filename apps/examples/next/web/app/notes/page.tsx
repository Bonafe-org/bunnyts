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
      <h1>Notes</h1>
      <p>Signed in as {data.user.email}</p>
      <NoteForm />
      <ul>
        {data.notes.map((note) => (
          <li key={note.id}>{note.title}</li>
        ))}
      </ul>
      <SignOut />
    </>
  )
}
