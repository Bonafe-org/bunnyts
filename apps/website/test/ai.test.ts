// What agents read: llms.txt, the full bundle, the docs manifest and lessons as Markdown.
// All of them are built from the content registry, so they are checked against it.
import { describe, expect, test } from "bun:test"
import { VERSION } from "@bunnyts/core"
import { GET as learnMarkdown } from "../app/api/learn-md/[[...slug]]/route"
import { GET as manifestRoute } from "../app/(en)/docs/index.json/route"
import { getContentEntries } from "../lib/content"
import { buildDocsManifest, type DocsManifest } from "../lib/content/manifest"
import { FLAT_LESSONS } from "../lib/learn/curriculum"
import { EXERCISES } from "../lib/learn/exercises"
import { buildLearnIndexMarkdown, readLessonMarkdown } from "../lib/learn/markdown"
import { buildLlmsFullTxt, buildLlmsTxt } from "../lib/llms"

const SITE = "https://bunnyts.bonafe.org"

describe("llms.txt", () => {
  test("links every guide, package page and lesson by its Markdown address", async () => {
    const text = await buildLlmsTxt()
    for (const entry of await getContentEntries()) {
      expect(text).toContain(`](${SITE}${entry.markdownHref})`)
    }
    expect(text).toContain("## Learn: Start here")
    expect(text).toContain("## Packages: Core")
    expect(text).toContain(`${SITE}/docs/index.json`)
    expect(text).toContain("searchDocs")
  })

  test("every link in it is a page the site serves", async () => {
    const known = new Set(
      (await getContentEntries()).map((entry) => `${SITE}${entry.markdownHref}`),
    )
    const links = [...(await buildLlmsTxt()).matchAll(/\]\((https:[^)]+)\)/g)].map((m) => m[1]!)
    expect(links.length).toBe(known.size)
    for (const link of links) expect(known.has(link)).toBe(true)
  })
})

describe("llms-full.txt", () => {
  test("holds every page once, lessons with their exercises", async () => {
    const text = await buildLlmsFullTxt()
    const sources = [...text.matchAll(/^<!-- Source: (\S+) -->$/gm)].map((m) => m[1]!)
    const entries = await getContentEntries()
    expect(sources.sort()).toEqual(entries.map((entry) => `${SITE}${entry.markdownHref}`).sort())
    expect(text).toContain("# Validate input")
    expect(text).toContain("### One solution")
    // No MDX component survives into the bundle.
    expect(text).not.toMatch(/<(CreateCommand|Callout|HumanOnly|AgentOnly|AgentToolSetup)\b/)
  })
})

describe("/docs/index.json", () => {
  test("is the registry written out, stamped with the core version", async () => {
    const res = await manifestRoute()
    expect(res.headers.get("content-type")).toContain("application/json")
    const manifest = (await res.json()) as DocsManifest
    expect(manifest).toEqual(JSON.parse(JSON.stringify(await buildDocsManifest())))
    expect(manifest.version).toBe(VERSION)
    expect(manifest.commit).toBeNull()

    const entries = await getContentEntries()
    expect(manifest.pages).toHaveLength(entries.length)
    expect(manifest.counts.doc + manifest.counts.package + manifest.counts.lesson).toBe(
      entries.length,
    )
    expect(manifest.counts.lesson).toBe(FLAT_LESSONS.length)
    expect(new Set(manifest.pages.map((page) => page.url)).size).toBe(entries.length)
  })

  test("pages carry their headings, and related links point at pages in the manifest", async () => {
    const manifest = await buildDocsManifest()
    const urls = new Set(manifest.pages.map((page) => page.url))
    const routing = manifest.pages.find((page) => page.url === `${SITE}/docs/routing`)!
    expect(routing).toMatchObject({
      kind: "doc",
      markdown: `${SITE}/docs/routing.md`,
      category: "Core",
    })
    expect(routing.headings[0]).toEqual({ id: "verb-methods", text: "Verb methods", level: 2 })
    expect(manifest.pages.find((page) => page.packageId === "@bunnyts/cors")?.kind).toBe("package")
    for (const page of manifest.pages) {
      for (const related of page.related) {
        // A lesson may point at the Explorer, which is not a documentation page.
        const path = related.split("?")[0]!
        expect(`${page.url} → ${related} ${urls.has(path) || path === `${SITE}/explorer`}`).toBe(
          `${page.url} → ${related} true`,
        )
      }
    }
  })
})

describe("lessons as Markdown", () => {
  test("an interactive lesson carries its prose, starter, checks and solution", async () => {
    const markdown = (await readLessonMarkdown("build", "validation"))!
    expect(markdown.startsWith("# Validate input\n\n> Describe a body")).toBe(true)
    expect(markdown).toContain('Lesson 4 of 9 in "Build an API". Runs in the browser')
    expect(markdown).toContain("## After this lesson you can")
    expect(markdown).toContain("## Your task")
    expect(markdown).toContain(EXERCISES.validation!.starter.files["src/app.ts"]!.trimEnd())
    expect(markdown).toContain(EXERCISES.validation!.solution.files["src/app.ts"]!.trimEnd())
    for (const check of EXERCISES.validation!.checks) expect(markdown).toContain(check.label)
    expect(markdown).toContain(`[Validation](${SITE}/docs/validation.md)`)
    expect(markdown).not.toContain('title="')
  })

  test("a guided lesson lists its checkpoints and has no exercise", async () => {
    const markdown = (await readLessonMarkdown("start", "setup"))!
    expect(markdown).toContain("Runs on your machine")
    expect(markdown).toContain("## Checkpoints")
    expect(markdown).toContain("bun create bunnyts my-api --template minimal")
    expect(markdown).not.toContain("## Exercise")
    expect(await readLessonMarkdown("start", "nope")).toBeNull()
  })

  test("the routes serve the curriculum and each lesson, with the page as canonical", async () => {
    const get = (slug: string[]) =>
      learnMarkdown(new Request("http://localhost/"), { params: Promise.resolve({ slug }) })

    const index = await get([])
    expect(index.headers.get("content-type")).toBe("text/markdown; charset=utf-8")
    expect(index.headers.get("link")).toBe(`<${SITE}/learn>; rel="canonical"`)
    expect(await index.text()).toBe(buildLearnIndexMarkdown())

    const lesson = await get(["ship", "openapi"])
    expect(lesson.status).toBe(200)
    expect(lesson.headers.get("link")).toBe(`<${SITE}/learn/ship/openapi>; rel="canonical"`)

    for (const slug of [["ship"], ["ship", "nope"], ["ship", "openapi", "extra"], ["..", "docs"]]) {
      expect((await get(slug)).status).toBe(404)
    }
  })

  test("the curriculum page links every lesson", () => {
    const index = buildLearnIndexMarkdown()
    for (const lesson of FLAT_LESSONS) expect(index).toContain(`](${SITE}${lesson.href}.md)`)
  })
})
