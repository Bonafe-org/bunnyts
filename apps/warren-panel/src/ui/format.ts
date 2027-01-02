/** Small pure helpers for what the panel prints. */
import { ApiError } from "bunny-warren-watch/api"
import type { TaskState, Tone } from "bunny-warren-watch/state"

export const shortId = (id: string | null | undefined): string =>
  typeof id === "string" && id !== "" ? id.slice(-6) : "?"

export function clock(iso: string | null): string {
  if (iso === null) return ""
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString([], { hour12: false })
}

export type ChipColor = "default" | "accent" | "success" | "warning" | "danger"

export const STATE_COLOR: Record<TaskState, ChipColor> = {
  proposed: "warning",
  queued: "default",
  leased: "accent",
  running: "accent",
  succeeded: "success",
  failed: "danger",
  cancelled: "default",
  rejected: "danger",
}

export const TONE_CLASS: Record<Tone, string> = {
  info: "text-foreground",
  good: "text-success",
  bad: "text-danger",
  warn: "text-warning",
  dim: "text-muted",
}

/** What to tell a person when Warren refused, without repeating anything it sent back. */
export function refusal(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return "The token was refused."
    if (err.status === 403 && err.code === "github_identity_required") {
      return "This Warren asks for a GitHub account first. With this token and a GitHub token in the environment, run: bun run github:link (in apps/warren)."
    }
    if (err.status === 403) return "This token is not allowed to do that here."
    if (err.status === 404) return "Not found. Check the project id."
    if (err.status === 409) return "Someone already decided this, or it changed meanwhile."
    if (err.status === 422 && err.code === "secret_detected") {
      return "The text looks like it contains a credential, so it was not stored."
    }
    if (err.status === 422) return "Warren did not accept that input."
    if (err.status === 429) {
      return err.retryAfterSeconds === undefined
        ? "Too many requests. Try again shortly."
        : `Too many requests. Try again in ${err.retryAfterSeconds} s.`
    }
    return `Warren answered ${err.status}.`
  }
  return "Cannot reach Warren. Is it running, and is this page's origin in WARREN_CORS_ORIGINS?"
}
