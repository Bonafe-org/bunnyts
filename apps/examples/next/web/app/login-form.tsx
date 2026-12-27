"use client"

import { useRouter } from "next/navigation"
import { useActionState } from "react"
import { safeParse } from "valibot"
import { Credentials } from "../../src/contracts.ts"
import { api } from "../lib/api/browser.ts"
import { toMessage } from "../lib/api/errors.ts"

interface FormState {
  readonly email?: string
  readonly error?: string
}

export function LoginForm() {
  const navigation = useRouter()
  const [state, submit, pending] = useActionState(
    async (_: FormState, form: FormData): Promise<FormState> => {
      // React clears the form after each submit, so hand the email back.
      const email = String(form.get("email"))
      const input = safeParse(Credentials, Object.fromEntries(form))
      if (!input.success) return { email, error: input.issues[0].message }
      try {
        await api.auth.login({ body: input.output })
      } catch (e) {
        return { email, error: toMessage(e) }
      }
      navigation.push("/notes")
      return { email }
    },
    {},
  )

  return (
    <form action={submit}>
      <label>
        Email
        <input name="email" type="email" autoComplete="username" defaultValue={state.email} />
      </label>
      <label>
        Password
        <input name="password" type="password" autoComplete="current-password" />
      </label>
      {state.error && <p role="alert">{state.error}</p>}
      <button type="submit" disabled={pending}>
        Sign in
      </button>
    </form>
  )
}
