"use client"

/**
 * A guided lesson's checklist. The steps run on the reader's machine, so nothing here can
 * verify them: the reader ticks what they have seen, and the page says so.
 */
import { Check } from "lucide-react"
import { personalizeText } from "@/lib/learn/personalize"
import { Inline } from "./inline"
import { usePreferences } from "./preferences"
import { setCheckpoint, useProgress } from "./progress"

export function Checkpoints({
  lessonId,
  items,
}: {
  readonly lessonId: string
  readonly items: readonly string[]
}) {
  const progress = useProgress()
  const prefs = usePreferences()
  const ticked = progress.checkpoints[lessonId] ?? []
  const done = progress.completed.includes(lessonId)

  return (
    <section className="l-checkpoints" aria-labelledby="checkpoints-title">
      <h2 id="checkpoints-title">Checkpoints</h2>
      <p className="l-note">
        These steps ran on your machine, so this page cannot check them. Tick each one once you have
        seen it yourself.
      </p>
      <ul>
        {items.map((item, position) => (
          <li key={item}>
            <label>
              <input
                type="checkbox"
                checked={ticked.includes(position)}
                onChange={(event) =>
                  setCheckpoint(lessonId, position, event.target.checked, items.length)
                }
              />
              <span>
                <Inline text={personalizeText(item, prefs)} />
              </span>
            </label>
          </li>
        ))}
      </ul>
      <p className="l-done" role="status" data-done={done || undefined}>
        {done ? (
          <>
            <Check aria-hidden="true" className="h-3.5 w-3.5" /> Lesson complete
          </>
        ) : (
          `${ticked.length} of ${items.length} ticked`
        )}
      </p>
    </section>
  )
}
