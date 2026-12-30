/** The Learning Center's two pages in any language; the English and the localized routes render these. */
import { ArrowLeft, ArrowRight } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { TranslationNotice } from "@/components/i18n/translation-notice"
import { JsonLd } from "@/components/json-ld"
import { Checkpoints } from "@/components/learn/checkpoints"
import { Inline } from "@/components/learn/inline"
import { LearnOverview } from "@/components/learn/learn-overview"
import { LessonRunner } from "@/components/learn/lesson-runner"
import { languageAlternates } from "@/lib/i18n/alternates"
import { fill, localizedPath } from "@/lib/i18n/paths"
import { localizedTracks, uiCopy } from "@/lib/i18n/ui"
import { compileLesson } from "@/lib/learn"
import { FLAT_LESSONS, flattenTracks } from "@/lib/learn/curriculum"
import { EXERCISES } from "@/lib/learn/exercises"
import { type LocaleCode, localeOf } from "@/lib/locales"
import { pageMetadata } from "@/lib/site"
import { docJsonLd } from "@/lib/structured-data"

export function learnMetadata(locale: LocaleCode): Metadata {
  const copy = uiCopy(locale).learn
  return pageMetadata({
    title: copy.title,
    description: copy.description,
    path: localizedPath(locale, "/learn"),
    languages: languageAlternates("/learn"),
  })
}

export function LearnPageView({ locale }: { readonly locale: LocaleCode }) {
  const copy = uiCopy(locale).learn
  const interactive = FLAT_LESSONS.filter((lesson) => lesson.kind === "interactive").length
  return (
    <div className="l-index">
      <JsonLd
        data={docJsonLd({
          title: copy.title,
          description: copy.description,
          path: localizedPath(locale, "/learn"),
        })}
      />
      <header className="l-hero">
        <h1>{copy.title}</h1>
        <p>{fill(copy.intro, { count: FLAT_LESSONS.length, interactive })}</p>
      </header>
      <LearnOverview />
    </div>
  )
}

export function lessonStaticParams() {
  return FLAT_LESSONS.map((lesson) => ({ track: lesson.track.id, lesson: lesson.id }))
}

function findLocalizedLesson(trackId: string, lessonId: string, locale: LocaleCode) {
  return flattenTracks(localizedTracks(locale)).find(
    (lesson) => lesson.track.id === trackId && lesson.id === lessonId,
  )
}

export function lessonMetadata(trackId: string, lessonId: string, locale: LocaleCode): Metadata {
  const copy = uiCopy(locale).learn
  const lesson = findLocalizedLesson(trackId, lessonId, locale)
  if (!lesson) return { title: copy.breadcrumb }
  return pageMetadata({
    title: `${lesson.title} · ${copy.title}`,
    description: lesson.summary.replaceAll("`", ""),
    path: localizedPath(locale, lesson.href),
    languages: languageAlternates(lesson.href),
  })
}

export async function LessonPageView({
  track,
  lesson: lessonId,
  locale,
}: {
  readonly track: string
  readonly lesson: string
  readonly locale: LocaleCode
}) {
  const compiled = await compileLesson(track, lessonId, locale)
  if (!compiled) notFound()
  const { lesson, content, previous, next, translation } = compiled
  const copy = uiCopy(locale).learn
  const to = (path: string) => localizedPath(locale, path)
  const exercise = lesson.kind === "interactive" ? EXERCISES[lesson.id] : undefined
  const contentLang = translation === "missing" ? "en" : localeOf(locale).tag

  return (
    <div className="l-lesson" data-kind={lesson.kind}>
      <JsonLd
        data={docJsonLd({
          title: lesson.title,
          description: lesson.summary.replaceAll("`", ""),
          path: to(lesson.href),
        })}
      />
      <article className="l-article">
        <header>
          <nav aria-label={uiCopy(locale).doc.breadcrumb} className="p-breadcrumb">
            <ol>
              <li>
                <Link href={to("/learn")}>{copy.breadcrumb}</Link>
              </li>
              <li>
                <Link href={to(`/learn#${lesson.track.id}`)}>{lesson.track.title}</Link>
              </li>
              <li aria-current="page">
                {fill(copy.lessonOf, { number: lesson.number, total: FLAT_LESSONS.length })}
              </li>
            </ol>
          </nav>
          <h1>{lesson.title}</h1>
          <p className="l-summary">
            <Inline text={lesson.summary} />
          </p>
          <p className="l-kind-line">
            <span className="p-chip">
              {lesson.kind === "interactive" ? copy.inBrowser : copy.onMachine}
            </span>
            {lesson.kind === "interactive" ? copy.interactiveNote : copy.guidedNote}
          </p>
          <div className="l-objectives">
            <h2>{copy.objectives}</h2>
            <ul>
              {lesson.objectives.map((objective) => (
                <li key={objective}>
                  <Inline text={objective} />
                </li>
              ))}
            </ul>
          </div>
        </header>

        <TranslationNotice
          state={translation}
          englishHref={lesson.href}
          copy={uiCopy(locale).doc}
        />

        <div className="docs-prose" lang={contentLang}>
          {content}
        </div>

        {lesson.checkpoints ? (
          <Checkpoints lessonId={lesson.id} items={lesson.checkpoints} />
        ) : null}

        <nav aria-label={copy.readMoreLabel} className="p-related">
          <div className="p-nav-heading !px-0">{copy.readMore}</div>
          <ul>
            {lesson.docs.map((link) => (
              <li key={link.href}>
                <Link href={to(link.href)}>{link.label}</Link>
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
            {...(next && { next: { href: to(next.href), title: next.title } })}
          />
        </aside>
      ) : null}

      <nav aria-label={copy.lessons} className="l-pager">
        {previous ? (
          <Link href={to(previous.href)} className="p-pager">
            <span>
              <ArrowLeft aria-hidden="true" className="h-3 w-3" /> {copy.previous}
            </span>
            {previous.title}
          </Link>
        ) : (
          <Link href={to("/learn")} className="p-pager">
            <span>
              <ArrowLeft aria-hidden="true" className="h-3 w-3" /> {copy.back}
            </span>
            {copy.allLessons}
          </Link>
        )}
        {next ? (
          <Link href={to(next.href)} className="p-pager" data-next>
            <span>
              {copy.next} <ArrowRight aria-hidden="true" className="h-3 w-3" />
            </span>
            {next.title}
          </Link>
        ) : (
          <Link href={to("/docs/packages")} className="p-pager" data-next>
            <span>
              {copy.next} <ArrowRight aria-hidden="true" className="h-3 w-3" />
            </span>
            {copy.browsePackages}
          </Link>
        )}
      </nav>
    </div>
  )
}
