"use client"

import { Button, Form, Input, Label, TextField } from "@heroui/react"
import { useRouter } from "next/navigation"
import { type FormEvent, useState, useTransition } from "react"
import { safeParse } from "valibot"
import { NewNote } from "../../../src/contracts.ts"
import { api } from "../../lib/api/browser.ts"
import { toMessage } from "../../lib/api/errors.ts"

export function NoteForm() {
  const navigation = useRouter()
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const input = safeParse(NewNote, { title: String(new FormData(form).get("title")) })
    if (!input.success) return setError(input.issues[0].message)
    startTransition(async () => {
      try {
        await api.notes.create({ body: input.output })
      } catch (e) {
        // A rejected title stays in the field.
        return setError(toMessage(e))
      }
      setError(undefined)
      form.reset()
      // The list is rendered on the server; ask for it again.
      navigation.refresh()
    })
  }

  return (
    <Form className="flex flex-col gap-4" onSubmit={submit}>
      <TextField name="title">
        <Label>Title</Label>
        <Input />
      </TextField>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <Button type="submit" isPending={pending}>
        Add note
      </Button>
    </Form>
  )
}
