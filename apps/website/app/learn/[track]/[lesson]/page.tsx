import { ArrowLeft, ArrowRight } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { JsonLd } from "@/components/json-ld"
import { Checkpoints } from "@/components/learn/checkpoints"
import { Inline } from "@/components/learn/inline"
import { LessonRunner } from "@/components/learn/lesson-runner"
import { compileLesson } from "@/lib/learn"
import { FLAT_LESSONS, findLesson } from "@/lib/learn/curriculum"
import { EXERCISES } from "@/lib/learn/exercises"
import { pageMetadata } from "@/lib/site"
import { docJsonLd } from "@/lib/structured-data"

interface PageProps {
  readonly params: Promise<{ readonly track: string; readonly lesson: string }>
}

export const dynamic = "force-static"
export const dynamicParams = false

export function generateStaticParams() {
  return FLAT_LESSONS.map((lesson) => ({ track: lesson.track.id, lesson: lesson.id }))
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { track, lesson: lessonId } = await params
  const lesson = findLesson(track, lessonId)
  if (!lesson) return { title: "Learn" }
  return pageMetadata({
    title: `${lesson.title} · Learn BunnyTS`,
    description: lesson.summary.replaceAll("`", ""),
    path: lesson.href,
  })
}

export default async function LessonPage({ params }: PageProps) {
  const { track, lesson: lessonId } = await params
  const compiled = await compileLesson(track, lessonId)
  if (!compiled) notFound()
  const { lesson, content, previous, next } = compiled
  const exercise = lesson.kind === "interactive" ? EXERCISES[lesson.id] : undefined

  return (
    <div className="l-lesson" data-kind={lesson.kind}>
      <JsonLd
        data={docJsonLd({
          title: lesson.title,
          description: lesson.summary.replaceAll("`", ""),
          path: lesson.href,
        })}
      />
      <article className="l-article">
        <header>
          <nav aria-label="Breadcrumb" className="p-breadcrumb">
            <ol>
              <li>
                <Link href="/learn">Learn</Link>
              </li>
              <li>
                <Link href={`/learn#${lesson.track.id}`}>{lesson.track.title}</Link>
              </li>
              <li aria-current="page">
                Lesson {lesson.number} of {FLAT_LESSONS.length}
              </li>
            </ol>
          </nav>
          <h1>{lesson.title}</h1>
          <p className="l-summary">
            <Inline text={lesson.summary} />
          </p>
          <p className="l-kind-line">
            <span className="p-chip">
              {lesson.kind === "interactive" ? "In your browser" : "On your machine"}
            </span>
            {lesson.kind === "interactive"
              ? "Your code runs here, on the real @bunnyts/core, and is checked with real requests."
              : "You run these steps yourself. The page cannot see your terminal."}
          </p>
          <div className="l-objectives">
            <h2>After this lesson you can</h2>
            <ul>
              {lesson.objectives.map((objective) => (
                <li key={objective}>
                  <Inline text={objective} />
                </li>
              ))}
            </ul>
          </div>
        </header>

        <div className="docs-prose">{content}</div>

        {lesson.checkpoints ? (
          <Checkpoints lessonId={lesson.id} items={lesson.checkpoints} />
        ) : null}

        <nav aria-label="Guides for this lesson" className="p-related">
          <div className="p-nav-heading !px-0">Read more</div>
          <ul>
            {lesson.docs.map((link) => (
              <li key={link.href}>
                <Link href={link.href}>{link.label}</Link>
              </li>
            ))}
          </ul>
        </nav>
      </article>

      {exercise ? (
        <aside className="l-exercise">
          <LessonRunner
            lessonId={lesson.id}
            exercise={exercise}
            {...(next && { next: { href: next.href, title: next.title } })}
          />
        </aside>
      ) : null}

      <nav aria-label="Lessons" className="l-pager">
        {previous ? (
          <Link href={previous.href} className="p-pager">
            <span>
              <ArrowLeft aria-hidden="true" className="h-3 w-3" /> Previous
            </span>
            {previous.title}
          </Link>
        ) : (
          <Link href="/learn" className="p-pager">
            <span>
              <ArrowLeft aria-hidden="true" className="h-3 w-3" /> Back
            </span>
            All lessons
          </Link>
        )}
        {next ? (
          <Link href={next.href} className="p-pager" data-next>
            <span>
              Next <ArrowRight aria-hidden="true" className="h-3 w-3" />
            </span>
            {next.title}
          </Link>
        ) : (
          <Link href="/docs/packages" className="p-pager" data-next>
            <span>
              Next <ArrowRight aria-hidden="true" className="h-3 w-3" />
            </span>
            Browse the packages
          </Link>
        )}
      </nav>
    </div>
  )
}
