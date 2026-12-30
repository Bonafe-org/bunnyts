/** Server side of the Learning Center: reads a lesson's MDX and compiles it. */
import type { ReactElement } from "react"
import { compileMdxSource, translatedToc } from "../docs"
import { readLocalizedSource, type TranslationState } from "../i18n/content"
import { localizeMdxLinks } from "../i18n/paths"
import { localizedTracks } from "../i18n/ui"
import { DEFAULT_LOCALE, type LocaleCode } from "../locales"
import { flattenTracks, type LessonEntry } from "./curriculum"
import { expandPersonalParts } from "./personalize"

/** A lesson's MDX in a locale, English when it has no translation. */
export function readLocalizedLesson(lesson: LessonEntry, locale: LocaleCode) {
  return readLocalizedSource("learn", `${lesson.track.id}/${lesson.id}.mdx`, locale)
}

/** The lesson as a reader with the default setup sees it, without its personal components. */
export async function readLessonText(
  lesson: LessonEntry,
  locale: LocaleCode = DEFAULT_LOCALE,
): Promise<string> {
  return expandPersonalParts((await readLocalizedLesson(lesson, locale)).source)
}

export interface CompiledLesson {
  /** The lesson with its title, summary, objectives and checkpoints in the locale asked for. */
  readonly lesson: LessonEntry
  readonly content: ReactElement
  readonly translation: TranslationState
  readonly previous: LessonEntry | undefined
  readonly next: LessonEntry | undefined
}

export async function compileLesson(
  trackId: string,
  lessonId: string,
  locale: LocaleCode = DEFAULT_LOCALE,
): Promise<CompiledLesson | null> {
  const lessons = flattenTracks(localizedTracks(locale))
  const lesson = lessons.find((entry) => entry.track.id === trackId && entry.id === lessonId)
  if (!lesson) return null
  const localized = await readLocalizedLesson(lesson, locale)
  const isTranslation = localized.state === "translated" || localized.state === "behind"
  const { content } = await compileMdxSource(
    localizeMdxLinks(localized.source, locale),
    isTranslation
      ? translatedToc(localized.source, localized.english).map((heading) => heading.id)
      : undefined,
  )
  return {
    lesson,
    content,
    translation: localized.state,
    previous: lessons[lesson.number - 2],
    next: lessons[lesson.number],
  }
}
