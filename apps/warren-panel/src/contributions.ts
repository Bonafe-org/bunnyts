/** What one actor did in a project, from the events the view still holds. */
import type { FeedLine, ViewState } from "bunny-warren-watch/state"

export interface Contributions {
  readonly tasksCreated: number
  readonly approved: number
  readonly rejected: number
  readonly cancellations: number
  readonly messages: number
  /** Everything the actor caused, newest first, at most `limit` lines. */
  readonly recent: readonly FeedLine[]
  /** How many events in all, which can be more than `recent` shows. */
  readonly events: number
}

/**
 * Counts by the actor of each event, which Warren sets from the token: nothing a
 * client wrote in a payload can add to someone's count. Events dropped from the view
 * (the feed keeps the latest, a task its latest) are not counted.
 */
export function contributionsOf(view: ViewState, actorId: string, limit = 100): Contributions {
  const mine = new Map<string, FeedLine>()
  const take = (line: FeedLine): void => {
    if (line.envelope.actor.id === actorId) mine.set(line.seq, line)
  }
  for (const task of view.tasks.values()) task.timeline.forEach(take)
  view.feed.forEach(take)

  let tasksCreated = 0
  let approved = 0
  let rejected = 0
  let cancellations = 0
  let messages = 0
  for (const line of mine.values()) {
    if (line.type === "warren.task.created") tasksCreated++
    else if (line.type === "warren.task.approved") approved++
    else if (line.type === "warren.task.rejected") rejected++
    else if (line.type === "warren.task.cancel_requested") cancellations++
    else if (line.type === "warren.intervention.message") messages++
  }
  const recent = [...mine.values()]
    .sort((a, b) => (BigInt(a.seq) < BigInt(b.seq) ? 1 : -1))
    .slice(0, limit)
  return { tasksCreated, approved, rejected, cancellations, messages, recent, events: mine.size }
}
