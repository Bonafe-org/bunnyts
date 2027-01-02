/** Applies text edits, leaving every character outside of them as it was. */
import type { TextEdit } from "../contracts/index.ts"

/** Two insertions at the same place also conflict, because their order would be a guess. */
export function conflicts(a: TextEdit, b: TextEdit): boolean {
  return a.start === b.start || (a.start < b.end && b.start < a.end)
}

/** `text` with the line endings that `file` uses. */
export const withLineEndingsOf = (file: string, text: string): string =>
  text.replaceAll(/\r?\n/g, file.includes("\r\n") ? "\r\n" : "\n")

/** The new text, or undefined when two edits touch the same characters. */
export function applyEdits(text: string, edits: readonly TextEdit[]): string | undefined {
  const sorted = [...edits].sort((a, b) => a.start - b.start || a.end - b.end)
  let out = ""
  let at = 0
  let previous: TextEdit | undefined
  for (const edit of sorted) {
    if (edit.start < at || edit.end < edit.start || edit.end > text.length) return undefined
    if (previous !== undefined && conflicts(previous, edit)) return undefined
    out += text.slice(at, edit.start) + withLineEndingsOf(text, edit.text)
    at = edit.end
    previous = edit
  }
  return out + text.slice(at)
}
