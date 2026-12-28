"use client"

import { Button, Form, Input, Label, TextField } from "@heroui/react"
import { useRouter } from "next/navigation"
import { type FormEvent, useState, useTransition } from "react"
import { safeParse } from "valibot"
import { Credentials } from "../../src/contracts.ts"
import { api } from "../lib/api/browser.ts"
import { toMessage } from "../lib/api/errors.ts"

export function LoginForm() {
  const navigation = useRouter()
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()

  function submit(event: FormEvent<HTMLFormElement>) {
    // Handled here, so the browser keeps what was typed when the API refuses it.
    event.preventDefault()
    const input = safeParse(Credentials, Object.fromEntries(new FormData(event.currentTarget)))
    if (!input.success) return setError(input.issues[0].message)
    startTransition(async () => {
      try {
        await api.auth.login({ body: input.output })
      } catch (e) {
        return setError(toMessage(e))
      }
      setError(undefined)
      navigation.push("/notes")
    })
  }

  return (
    <Form className="flex flex-col gap-4" onSubmit={submit}>
      <TextField name="email" type="email" autoComplete="username">
        <Label>Email</Label>
        <Input />
      </TextField>
      <TextField name="password" type="password" autoComplete="current-password">
        <Label>Password</Label>
        <Input />
      </TextField>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <Button type="submit" isPending={pending}>
        Sign in
      </Button>
    </Form>
  )
}
