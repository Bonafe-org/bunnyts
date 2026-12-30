/** Lessons as clean Markdown, for agents and for copying: the prose, then the whole exercise. */
import { docMarkdownHref, mdxToCleanMarkdown } from "../docs-raw"
import { localizedPath } from "../i18n/paths"
import { localizedTracks, uiCopy } from "../i18n/ui"
import { DEFAULT_LOCALE, type LocaleCode } from "../locales"
import { SITE_URL } from "../site"
import { flattenTracks, type LessonEntry } from "./curriculum"
import { EXERCISES } from "./exercises"
import { readLessonText } from "./index"
import type { Expectation } from "./types"

export const LEARN_MARKDOWN_HREF = "/learn.md"

export function lessonMarkdownHref(lesson: LessonEntry): string {
  return `${lesson.href}.md`
}

/** A guide's Markdown address; anything else (the Explorer) keeps its page address. */
function markdownLink(href: string, locale: LocaleCode): string {
  const docs = /^\/docs(?:\/([^?#]+))?$/.exec(href)
  return `${SITE_URL}${localizedPath(locale, docs ? docMarkdownHref(docs[1] ?? "") : href)}`
}

function expectation(expect: Expectation): string {
  const parts = [`status ${expect.status}`]
  if (expect.json !== undefined) parts.push(`JSON containing \`${JSON.stringify(expect.json)}\``)
  if (expect.header) {
    parts.push(
      expect.header.value === undefined
        ? `a \`${expect.header.name}\` header`
        : `header \`${expect.header.name}: ${expect.header.value}\``,
    )
  }
  if (expect.bodyExcludes !== undefined) {
    parts.push(`a body without \`${expect.bodyExcludes}\``)
  }
  return parts.join(", ")
}

function files(project: { readonly files: Readonly<Record<string, string>> }): string {
  return Object.entries(project.files)
    .map(([path, code]) => `\`${path}\`:\n\n\`\`\`ts\n${code.trimEnd()}\n\`\`\``)
    .join("\n\n")
}

function exerciseMarkdown(lesson: LessonEntry, locale: LocaleCode): string {
  const exercise = EXERCISES[lesson.id]
  if (!exercise) return ""
  const checks = exercise.checks.map((check) => {
    const body = check.request.body ? ` with body \`${check.request.body}\`` : ""
    const headers = Object.entries(check.request.headers)
      .map(([name, value]) => ` and header \`${name}: ${value}\``)
      .join("")
    return `- ${check.label}: \`${check.request.method} ${check.request.path}\`${body}${headers} answers ${expectation(check.expect)}.`
  })
  return [
    "## Exercise",
    "",
    `The page at ${SITE_URL}${localizedPath(locale, lesson.href)} runs this in the browser. The checks are sent in order to a freshly built app.`,
    "",
    "### Starting code",
    "",
    files(exercise.starter),
    "",
    "### Checks",
    "",
    ...checks,
    "",
    "### One solution",
    "",
    files(exercise.solution),
  ].join("\n")
}

/**
 * A lesson as Markdown. In another `locale` the lesson's own words are translated; the
 * frame around them (section headings, the exercise's checks) stays in English, the language
 * the code and its checks are written in.
 */
export async function readLessonMarkdown(
  trackId: string,
  lessonId: string,
  locale: LocaleCode = DEFAULT_LOCALE,
): Promise<string | null> {
  const lessons = flattenTracks(localizedTracks(locale))
  const lesson = lessons.find((entry) => entry.track.id === trackId && entry.id === lessonId)
  if (!lesson) return null
  const prose = mdxToCleanMarkdown(
    await readLessonText(lesson, locale),
    lesson.title,
    lesson.summary,
    locale,
  ).trimEnd()
  const [head = "", ...rest] = prose.split("\n\n")
  const where =
    lesson.kind === "interactive"
      ? "Runs in the browser, checked with real requests."
      : "Runs on your machine; the checkpoints are confirmed by the reader."

  const parts = [
    head,
    // `mdxToCleanMarkdown` wrote the summary as a blockquote right after the title.
    rest[0] ?? "",
    `Lesson ${lesson.number} of ${lessons.length} in "${lesson.track.title}". ${where}`,
    ["## After this lesson you can", "", ...lesson.objectives.map((item) => `- ${item}`)].join(
      "\n",
    ),
    ...rest.slice(1),
  ]
  const exercise = exerciseMarkdown(lesson, locale)
  if (exercise) parts.push(exercise)
  if (lesson.checkpoints) {
    parts.push(
      ["## Checkpoints", "", ...lesson.checkpoints.map((item) => `- [ ] ${item}`)].join("\n"),
    )
  }
  parts.push(
    [
      "## Read more",
      "",
      ...lesson.docs.map((link) => `- [${link.label}](${markdownLink(link.href, locale)})`),
    ].join("\n"),
  )
  return `${parts.join("\n\n")}\n`
}

/** The curriculum as one Markdown page, with a link to each lesson's Markdown. */
export function buildLearnIndexMarkdown(locale: LocaleCode = DEFAULT_LOCALE): string {
  const tracks = localizedTracks(locale)
  const lessons = flattenTracks(tracks)
  // English keeps its own short summary; the other languages use the Learn page's words.
  const copy = uiCopy(locale).learn
  const lines = [
    `# ${copy.title}`,
    "",
    locale === DEFAULT_LOCALE
      ? `> ${lessons.length} lessons, from an empty folder to a tested, documented API.`
      : `> ${copy.description}`,
  ]
  for (const track of tracks) {
    lines.push("", `## ${track.title}`, "", track.summary, "")
    for (const lesson of lessons.filter((entry) => entry.track.id === track.id)) {
      const href = localizedPath(locale, lessonMarkdownHref(lesson))
      lines.push(`${lesson.number}. [${lesson.title}](${SITE_URL}${href}): ${lesson.summary}`)
    }
  }
  return `${lines.join("\n")}\n`
}
