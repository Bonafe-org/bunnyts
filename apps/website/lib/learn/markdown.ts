/** Lessons as clean Markdown, for agents and for copying: the prose, then the whole exercise. */
import { docMarkdownHref, mdxToCleanMarkdown } from "../docs-raw"
import { SITE_URL } from "../site"
import { FLAT_LESSONS, findLesson, type LessonEntry, TRACKS } from "./curriculum"
import { EXERCISES } from "./exercises"
import { readLessonSource } from "./index"
import type { Expectation } from "./types"

export const LEARN_MARKDOWN_HREF = "/learn.md"

export function lessonMarkdownHref(lesson: LessonEntry): string {
  return `${lesson.href}.md`
}

/** A guide's Markdown address; anything else (the Explorer) keeps its page address. */
function markdownLink(href: string): string {
  const docs = /^\/docs(?:\/([^?#]+))?$/.exec(href)
  return `${SITE_URL}${docs ? docMarkdownHref(docs[1] ?? "") : href}`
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

function exerciseMarkdown(lesson: LessonEntry): string {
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
    `The page at ${SITE_URL}${lesson.href} runs this in the browser. The checks are sent in order to a freshly built app.`,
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

export async function readLessonMarkdown(
  trackId: string,
  lessonId: string,
): Promise<string | null> {
  const lesson = findLesson(trackId, lessonId)
  if (!lesson) return null
  const prose = mdxToCleanMarkdown(
    await readLessonSource(lesson),
    lesson.title,
    lesson.summary,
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
    `Lesson ${lesson.number} of ${FLAT_LESSONS.length} in "${lesson.track.title}". ${where}`,
    ["## After this lesson you can", "", ...lesson.objectives.map((item) => `- ${item}`)].join(
      "\n",
    ),
    ...rest.slice(1),
  ]
  const exercise = exerciseMarkdown(lesson)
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
      ...lesson.docs.map((link) => `- [${link.label}](${markdownLink(link.href)})`),
    ].join("\n"),
  )
  return `${parts.join("\n\n")}\n`
}

/** The curriculum as one Markdown page, with a link to each lesson's Markdown. */
export function buildLearnIndexMarkdown(): string {
  const lines = [
    "# Learn BunnyTS",
    "",
    `> ${FLAT_LESSONS.length} lessons, from an empty folder to a tested, documented API.`,
  ]
  for (const track of TRACKS) {
    lines.push("", `## ${track.title}`, "", track.summary, "")
    for (const lesson of FLAT_LESSONS.filter((entry) => entry.track.id === track.id)) {
      lines.push(
        `${lesson.number}. [${lesson.title}](${SITE_URL}${lessonMarkdownHref(lesson)}): ${lesson.summary}`,
      )
    }
  }
  return `${lines.join("\n")}\n`
}
