"use client"

/** The curriculum on `/learn`, with this browser's progress and a link to carry on. */
import { ArrowRight, Check } from "lucide-react"
import Link from "next/link"
import { FLAT_LESSONS, TRACKS } from "@/lib/learn/curriculum"
import { Inline } from "./inline"
import { resetProgress, useProgress } from "./progress"
import { SetupForm } from "./setup-form"

const KIND_LABEL = { interactive: "In your browser", guided: "On your machine" } as const

export function LearnOverview() {
  const { completed } = useProgress()
  const done = FLAT_LESSONS.filter((lesson) => completed.includes(lesson.id)).length
  const upNext = FLAT_LESSONS.find((lesson) => !completed.includes(lesson.id))

  return (
    <>
      <SetupForm />
      <div className="l-progress">
        <div
          className="l-meter"
          role="progressbar"
          aria-label="Lessons complete"
          aria-valuemin={0}
          aria-valuemax={FLAT_LESSONS.length}
          aria-valuenow={done}
        >
          <span style={{ width: `${(done / FLAT_LESSONS.length) * 100}%` }} />
        </div>
        <p>
          {done} of {FLAT_LESSONS.length} lessons complete
        </p>
        {upNext ? (
          <Link href={upNext.href} className="l-continue">
            {done === 0 ? "Start" : "Continue"}: {upNext.title}
            <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
          </Link>
        ) : (
          <p className="l-done" data-done>
            <Check aria-hidden="true" className="h-3.5 w-3.5" /> All lessons complete
          </p>
        )}
        {done > 0 ? (
          <button type="button" className="pg-link l-reset" onClick={resetProgress}>
            Clear progress
          </button>
        ) : null}
      </div>

      {TRACKS.map((track) => (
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
            {FLAT_LESSONS.filter((lesson) => lesson.track.id === track.id).map((lesson) => {
              const isDone = completed.includes(lesson.id)
              return (
                <li key={lesson.id}>
                  <Link href={lesson.href} className="l-row" data-done={isDone || undefined}>
                    <span className="l-number" aria-hidden="true">
                      {isDone ? <Check className="h-3.5 w-3.5" /> : lesson.number}
                    </span>
                    <span className="l-row-text">
                      <span className="l-row-title">
                        {lesson.title}
                        {isDone ? <span className="sr-only"> (complete)</span> : null}
                      </span>
                      <span className="l-row-summary">
                        <Inline text={lesson.summary} />
                      </span>
                    </span>
                    <span className="p-chip l-kind">{KIND_LABEL[lesson.kind]}</span>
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
