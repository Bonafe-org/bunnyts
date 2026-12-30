/** Server side of the Learning Center: reads a lesson's MDX and compiles it. */
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import type { ReactElement } from "react"
import { contentDir } from "../content-dir"
import { compileMdxSource } from "../docs"
import { FLAT_LESSONS, findLesson, type LessonEntry } from "./curriculum"
import { expandPersonalParts } from "./personalize"

export function readLessonSource(lesson: LessonEntry): Promise<string> {
  return readFile(join(contentDir("learn"), lesson.track.id, `${lesson.id}.mdx`), "utf8")
}

/** The lesson as a reader with the default setup sees it, without its personal components. */
export async function readLessonText(lesson: LessonEntry): Promise<string> {
  return expandPersonalParts(await readLessonSource(lesson))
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
