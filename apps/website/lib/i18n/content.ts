/** Reads a docs page or lesson in a locale, falling back to English and saying which one it got. */
import { readFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { contentDir } from "../content-dir"
import { DEFAULT_LOCALE, type LocaleCode } from "../locales"
import { sourceHash } from "./translation-check"

/**
 * `original`: the English page, asked for in English. `translated`: a translation made from
 * the current English text. `behind`: a translation made from an older English text.
 * `missing`: no translation exists, so this is the English page.
 */
export type TranslationState = "original" | "translated" | "behind" | "missing"

export interface LocalizedSource {
  readonly source: string
  /** The English page, which owns heading ids. Same as `source` unless a translation was read. */
  readonly english: string
  readonly state: TranslationState
}

/** `file` is relative to the section: `routing.mdx`, `packages/cors.mdx`, `start/setup.mdx`. */
export async function readLocalizedSource(
  section: "docs" | "learn",
  file: string,
  locale: LocaleCode,
): Promise<LocalizedSource> {
  const english = await readFile(join(contentDir(section), file), "utf8")
  if (locale === DEFAULT_LOCALE) return { source: english, english, state: "original" }
  let translated: string
  try {
    translated = await readFile(
      join(dirname(contentDir(section)), "i18n", locale, section, file),
      "utf8",
    )
  } catch {
    return { source: english, english, state: "missing" }
  }
  const stamp = /^sourceHash:\s*(\S+)\s*$/m.exec(translated.split("\n---")[0] ?? "")?.[1]
  return {
    source: translated,
    english,
    state: stamp === sourceHash(english) ? "translated" : "behind",
  }
}
