"use client"

/**
 * A guided lesson's checklist. The steps run on the reader's machine, so nothing here can
 * verify them: the reader ticks what they have seen, and the page says so.
 */
import { Check } from "lucide-react"
import { useUi } from "@/components/i18n/locale-context"
import { fill } from "@/lib/i18n/paths"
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
  const text = useUi().copy.learn
  const ticked = progress.checkpoints[lessonId] ?? []
  const done = progress.completed.includes(lessonId)

  return (
    <section className="l-checkpoints" aria-labelledby="checkpoints-title">
      <h2 id="checkpoints-title">{text.checkpoints}</h2>
      <p className="l-note">{text.checkpointsNote}</p>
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
            <Check aria-hidden="true" className="h-3.5 w-3.5" /> {text.lessonComplete}
          </>
        ) : (
          fill(text.ticked, { ticked: ticked.length, total: items.length })
        )}
      </p>
    </section>
  )
}
