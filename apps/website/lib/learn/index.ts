/** Server side of the Learning Center: reads a lesson's MDX, compiles it, and indexes it. */
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import type { ReactElement } from "react"
import { parseDocSource } from "../content"
import type { SearchRecord } from "../content/search-records"
import { compileMdxSource } from "../docs"
import { FLAT_LESSONS, findLesson, type LessonEntry } from "./curriculum"

const LEARN_DIR = join(process.cwd(), "content", "learn")

export function readLessonSource(lesson: LessonEntry): Promise<string> {
  return readFile(join(LEARN_DIR, lesson.track.id, `${lesson.id}.mdx`), "utf8")
}

export interface CompiledLesson {
  readonly lesson: LessonEntry
  readonly content: ReactElement
  readonly previous: LessonEntry | undefined
  readonly next: LessonEntry | undefined
}

export async function compileLesson(
  trackId: string,
  lessonId: string,
): Promise<CompiledLesson | null> {
  const lesson = findLesson(trackId, lessonId)
  if (!lesson) return null
  const { content } = await compileMdxSource(await readLessonSource(lesson))
  return {
    lesson,
    content,
    previous: FLAT_LESSONS[lesson.number - 2],
    next: FLAT_LESSONS[lesson.number],
  }
}

/** One record per lesson and per heading in it, for the command palette. */
export async function lessonSearchRecords(): Promise<readonly SearchRecord[]> {
  const records: SearchRecord[] = []
  for (const lesson of FLAT_LESSONS) {
    const parsed = parseDocSource(await readLessonSource(lesson))
    const base = {
      kind: "lesson" as const,
      title: lesson.title,
      category: lesson.track.title,
      keywords: lesson.id,
    }
    records.push({
      ...base,
      id: lesson.href,
      href: lesson.href,
      text: `${lesson.summary} ${lesson.objectives.join(". ")} ${parsed.intro}`.replaceAll("`", ""),
    })
    for (const section of parsed.sections) {
      records.push({
        ...base,
        id: `${lesson.href}#${section.id}`,
        heading: section.heading,
        href: `${lesson.href}#${section.id}`,
        text: section.text.slice(0, 900),
      })
    }
  }
  return records
}
