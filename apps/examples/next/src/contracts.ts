/** What the API and the web app agree on. Safe to import from either: no server code here. */

import * as v from "valibot"

export const Credentials = v.object({
  email: v.pipe(v.string(), v.trim(), v.email("Enter a valid email")),
  password: v.pipe(v.string(), v.nonEmpty("Enter your password")),
})

export const NewNote = v.object({
  title: v.pipe(
    v.string(),
    v.trim(),
    v.nonEmpty("Give the note a title"),
    v.maxLength(80, "Keep the title under 80 characters"),
  ),
})

export interface User {
  readonly id: string
  readonly email: string
}

export interface Note {
  readonly id: string
  readonly title: string
  readonly createdAt: string
}
