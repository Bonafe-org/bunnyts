/** The interface dictionary and the curriculum's words for a locale. Server only: it imports every language. */
import { TRACKS, type Track } from "../../learn/curriculum"
import { DEFAULT_LOCALE, type LocaleCode } from "../../locales"
import { curriculum as curriculumHi } from "../curriculum/hi"
import { curriculum as curriculumPt } from "../curriculum/pt"
import { curriculum as curriculumPtBr } from "../curriculum/pt-br"
import { curriculum as curriculumRu } from "../curriculum/ru"
import { curriculum as curriculumZhCn } from "../curriculum/zh-cn"
import { en } from "./en"
import { ui as hi } from "./hi"
import { ui as pt } from "./pt"
import { ui as ptBr } from "./pt-br"
import { ui as ru } from "./ru"
import type { CurriculumCopy, UiCopy } from "./types"
import { ui as zhCn } from "./zh-cn"

const UI: Readonly<Record<LocaleCode, UiCopy>> = {
  en,
  "pt-br": ptBr,
  pt,
  "zh-cn": zhCn,
  ru,
  hi,
}

export const CURRICULUM: Readonly<Record<Exclude<LocaleCode, "en">, CurriculumCopy>> = {
  "pt-br": curriculumPtBr,
  pt: curriculumPt,
  "zh-cn": curriculumZhCn,
  ru: curriculumRu,
  hi: curriculumHi,
}

export function uiCopy(locale: LocaleCode): UiCopy {
  return UI[locale]
}

/** The curriculum with its titles, summaries, objectives and checkpoints in a locale. */
export function localizedTracks(locale: LocaleCode): readonly Track[] {
  if (locale === "en") return TRACKS
  const copy = CURRICULUM[locale]
  return TRACKS.map((track) => ({
    ...track,
    ...copy.tracks[track.id],
    lessons: track.lessons.map((lesson) => {
      const words = copy.lessons[lesson.id]
      if (!words) return lesson
      return {
        ...lesson,
        title: words.title,
        summary: words.summary,
        objectives: words.objectives,
        docs: lesson.docs.map((link, index) => ({
          ...link,
          label: words.docs[index] ?? link.label,
        })),
        ...(lesson.checkpoints && words.checkpoints ? { checkpoints: words.checkpoints } : {}),
      }
    }),
  }))
}
