"use client"

import { useRouter } from "next/navigation"
import { useActionState } from "react"
import { safeParse } from "valibot"
import { NewNote } from "../../../src/contracts.ts"
import { api } from "../../lib/api/browser.ts"
import { toMessage } from "../../lib/api/errors.ts"

interface FormState {
  readonly title?: string
  readonly error?: string
}

export function NoteForm() {
  const navigation = useRouter()
  const [state, submit, pending] = useActionState(
    async (_: FormState, form: FormData): Promise<FormState> => {
      // React clears the form after each submit, so hand a rejected title back.
      const title = String(form.get("title"))
      const input = safeParse(NewNote, { title })
      if (!input.success) return { title, error: input.issues[0].message }
      try {
        await api.notes.create({ body: input.output })
      } catch (e) {
        return { title, error: toMessage(e) }
      }
      // The list is rendered on the server; ask for it again.
      navigation.refresh()
      return {}
    },
    {},
  )

  return (
    <form action={submit}>
      <label>
        Title
        <input name="title" defaultValue={state.title} />
      </label>
      {state.error && <p role="alert">{state.error}</p>}
      <button type="submit" disabled={pending}>
        Add note
      </button>
    </form>
  )
}
