"use client"

/** The curriculum on `/learn`, with this browser's progress and a link to carry on. */
import { ArrowRight, Check } from "lucide-react"
import Link from "next/link"
import { useUi } from "@/components/i18n/locale-context"
import { fill } from "@/lib/i18n/paths"
import { flattenTracks } from "@/lib/learn/curriculum"
import { Inline } from "./inline"
import { resetProgress, useProgress } from "./progress"
import { SetupForm } from "./setup-form"

export function LearnOverview() {
  const { completed } = useProgress()
  const { copy, tracks, href } = useUi()
  const text = copy.learn
  const lessons = flattenTracks(tracks)
  const done = lessons.filter((lesson) => completed.includes(lesson.id)).length
  const upNext = lessons.find((lesson) => !completed.includes(lesson.id))

  return (
    <>
      <SetupForm />
      <div className="l-progress">
        <div
          className="l-meter"
          role="progressbar"
          aria-label={text.progressLabel}
          aria-valuemin={0}
          aria-valuemax={lessons.length}
          aria-valuenow={done}
        >
          <span style={{ width: `${(done / lessons.length) * 100}%` }} />
        </div>
        <p>{fill(text.progress, { done, total: lessons.length })}</p>
        {upNext ? (
          <Link href={href(upNext.href)} className="l-continue">
            {done === 0 ? text.start : text.continue}: {upNext.title}
            <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
          </Link>
        ) : (
          <p className="l-done" data-done>
            <Check aria-hidden="true" className="h-3.5 w-3.5" /> {text.allComplete}
          </p>
        )}
        {done > 0 ? (
          <button type="button" className="pg-link l-reset" onClick={resetProgress}>
            {text.clearProgress}
          </button>
        ) : null}
      </div>

      {tracks.map((track) => (
        <section
          key={track.id}
          id={track.id}
          className="l-track"
          aria-labelledby={`${track.id}-title`}
        >
          <header>
            <h2 id={`${track.id}-title`}>{track.title}</h2>
            <p>{track.summary}</p>
          </header>
          <ol>
            {lessons
              .filter((lesson) => lesson.track.id === track.id)
              .map((lesson) => {
                const isDone = completed.includes(lesson.id)
                return (
                  <li key={lesson.id}>
                    <Link
                      href={href(lesson.href)}
                      className="l-row"
                      data-done={isDone || undefined}
                    >
                      <span className="l-number" aria-hidden="true">
                        {isDone ? <Check className="h-3.5 w-3.5" /> : lesson.number}
                      </span>
                      <span className="l-row-text">
                        <span className="l-row-title">
                          {lesson.title}
                          {isDone ? <span className="sr-only"> ({text.complete})</span> : null}
                        </span>
                        <span className="l-row-summary">
                          <Inline text={lesson.summary} />
                        </span>
                      </span>
                      <span className="p-chip l-kind">
                        {lesson.kind === "interactive" ? text.inBrowser : text.onMachine}
                      </span>
                    </Link>
                  </li>
                )
              })}
          </ol>
        </section>
      ))}
    </>
  )
}
