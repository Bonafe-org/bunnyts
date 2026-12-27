/** What the API and the UI agree on. Safe to import from either: no server code here. */

import * as v from "valibot"

export const NewNote = v.object({
  title: v.pipe(
    v.string(),
    v.trim(),
    v.nonEmpty("Give the note a title"),
    v.maxLength(80, "Keep the title under 80 characters"),
  ),
})

export interface Note {
  readonly id: string
  readonly title: string
  readonly createdAt: string
}
