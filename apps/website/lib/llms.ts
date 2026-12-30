/** `/llms.txt` and `/llms-full.txt`, built from the same content registry as search. */
import { type ContentEntry, getContentEntries } from "./content"
import { readDocMarkdown } from "./docs-raw"
import { FLAT_LESSONS } from "./learn/curriculum"
import { LEARN_MARKDOWN_HREF, lessonMarkdownHref, readLessonMarkdown } from "./learn/markdown"
import { PREFIXED_LOCALES } from "./locales"
import { DESCRIPTION, HOME_HEADLINE, SITE_URL } from "./site"

export const DOCS_MANIFEST_HREF = "/docs/index.json"

/** Package categories reuse two guide group names ("Core", "Integrations"). */
function sectionHeading(entry: ContentEntry): string {
  if (entry.kind === "package") return `Packages: ${entry.category}`
  if (entry.kind === "lesson") return `Learn: ${entry.category}`
  return entry.category
}

/** Package pages keep the import name next to the display name: `JWT auth (@bunnyts/auth-jwt)`. */
function entryTitle(entry: ContentEntry): string {
  return entry.packageId ? `${entry.title} (${entry.packageId})` : entry.title
}

export async function buildLlmsTxt(): Promise<string> {
  const lines: string[] = [
    "# BunnyTS",
    "",
    `> ${HOME_HEADLINE}. ${DESCRIPTION}`,
    "",
    "BunnyTS is an open-source (MIT) API framework that runs on Bun. Routes compile onto `Bun.serve({ routes })` with Standard Schema validation and secure-by-default headers. Components are copied into your repository as TypeScript source.",
    "",
    "## Quick start for coding agents",
    "",
    "- Scaffold a new project: `bun create bunnyts my-api`",
    "- Install agent instructions (`AGENTS.md`): `bunny add agent-rules`",
    "- Add any component into `src/bunny/<name>/`: `bunny add <name>`",
    "- Hosted MCP server (JSON-RPC 2.0) for the registry and these docs: `https://bunnyts.bonafe.org/mcp` (`searchDocs`, `getDoc`, `listDocs`, `listComponents`, `getComponent`)",
    "- Complete docs bundle in a single file: `https://bunnyts.bonafe.org/llms-full.txt`",
    `- Machine-readable index of every page, with headings and versions: \`${SITE_URL}${DOCS_MANIFEST_HREF}\``,
    "- Every documentation page and lesson is available as clean Markdown by appending `.md` to its URL.",
    `- The pages listed here are in English. Translations (${PREFIXED_LOCALES.map((locale) => `${locale.name}: \`/${locale.code}\``).join(", ")}) are at the same path after the language prefix, for example \`${SITE_URL}/pt-br/docs/routing.md\`.`,
    "",
    "## Core conventions",
    "",
    "- Default-export `new Bunny()` in `src/app.ts` so Bun auto-serves without calling `.listen()`.",
    "- Always return through `@bunnyts/core` response helpers (`ok`, `created`, `notFound`, `noContent`, etc.).",
    "- Always validate route `params`, `query`, `body`, and `headers` with a Standard Schema library (`valibot`, `zod`, `arktype`).",
    "- Verify changes with `bun check && bun test` using in-process `app.fetch(new Request(...))` tests.",
  ]

  let heading = ""
  for (const entry of await getContentEntries()) {
    const section = sectionHeading(entry)
    if (section !== heading) {
      heading = section
      lines.push("", `## ${section}`, "")
    }
    const link = `- [${entryTitle(entry)}](${SITE_URL}${entry.markdownHref})`
    lines.push(entry.description ? `${link}: ${entry.description}` : link)
  }

  return `${lines.join("\n")}\n`
}

export async function buildLlmsFullTxt(): Promise<string> {
  const sections: string[] = [
    "# BunnyTS — Complete Documentation",
    "",
    "> Complete Markdown documentation for BunnyTS and all official packages, followed by the lessons. Source index: https://bunnyts.bonafe.org/llms.txt",
  ]
  const add = (href: string, markdown: string | null) => {
    if (!markdown) return
    sections.push("", "---", "", `<!-- Source: ${SITE_URL}${href} -->`, "", markdown.trim())
  }

  for (const entry of await getContentEntries()) {
    if (entry.kind === "lesson") continue
    add(entry.markdownHref, await readDocMarkdown(entry.slug === "" ? [] : entry.slug.split("/")))
  }
  for (const lesson of FLAT_LESSONS) {
    add(lessonMarkdownHref(lesson), await readLessonMarkdown(lesson.track.id, lesson.id))
  }

  return `${sections.join("\n")}\n`
}

export { LEARN_MARKDOWN_HREF }
