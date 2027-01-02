// Every internal link on the site leads somewhere: links written in MDX, links the content
// registry carries, links in the lesson curriculum, the Explorer's panels and the palette.
import { describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { Glob } from "bun"
import { generateStaticParams as schemaFiles } from "../app/schema/[file]/route"
import sitemap from "../app/sitemap"
import { getExplorerViews } from "../lib/architecture"
import { getContentEntries } from "../lib/content"
import { extractToc, FLAT_DOCS } from "../lib/docs"
import { splitLocale } from "../lib/i18n/paths"
import { TRACKS } from "../lib/learn/curriculum"
import { LOCALES, landingPath } from "../lib/locales"
import { PLAYGROUND_TEMPLATES as TEMPLATES } from "../lib/playground/templates"

const SITE = join(import.meta.dir, "..")
const ORIGIN = "https://bunnyts.bonafe.org"

/** Pages that are not documents: an app route each, or a file in `public/`. */
const ROUTES = new Set([
  "/",
  "/docs/packages",
  "/explorer",
  "/playground",
  "/akasha",
  "/learn",
  "/learn.md",
  "/llms.txt",
  "/llms-full.txt",
  "/docs/index.json",
  "/search-index.json",
  "/schema.json",
  "/mcp",
  "/r/index.json",
  // The landing page in each other language.
  ...LOCALES.map(({ code }) => landingPath(code)),
  ...schemaFiles().map(({ file }) => `/schema/${file}`),
])

interface Page {
  readonly href: string
  readonly anchors: ReadonlySet<string>
}

const entries = await getContentEntries()
const pages = new Map<string, Page>()
const sources = new Map<string, string>()
for (const entry of entries) {
  const file =
    entry.kind === "lesson"
      ? join(SITE, "content", `${entry.slug}.mdx`)
      : join(SITE, "content", "docs", `${entry.slug || "index"}.mdx`)
  const source = await readFile(file, "utf8")
  sources.set(entry.href, source)
  pages.set(entry.href, {
    href: entry.href,
    anchors: new Set(extractToc(source).map((heading) => heading.id)),
  })
}

/** Why a link is broken, or nothing if it leads somewhere. */
function problem(link: string, from: string): string | undefined {
  let target = link.startsWith(ORIGIN) ? link.slice(ORIGIN.length) || "/" : link
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return undefined // another site, mailto:
  if (target.startsWith("#")) target = `${from}${target}`
  if (!target.startsWith("/")) return "is relative; write the path from the site root"

  const [pathAndQuery = "", anchor] = target.split("#")
  const [prefixed = "", query] = pathAndQuery.split("?")
  // A translated page has the pages and anchors of its English original.
  const { path } = splitLocale(prefixed)
  const clean = path.length > 1 ? path.replace(/\/$/, "") : path

  if (clean === "/explorer" && query) {
    const view = new URLSearchParams(query).get("view")
    return view === null || view === "packages" || view === "lifecycle"
      ? undefined
      : `asks for an Explorer view that does not exist: ${view}`
  }
  if (clean === "/playground" && query) {
    const template = new URLSearchParams(query).get("template")
    return template === null || TEMPLATES.some((candidate) => candidate.id === template)
      ? undefined
      : `asks for a playground template that does not exist: ${template}`
  }
  if (ROUTES.has(clean)) return anchor ? "has an anchor on a page without headings" : undefined
  if (clean.startsWith("/r/")) return undefined // registry items are checked by registry.test.ts

  const page = pages.get(clean.replace(/\.md$/, ""))
  if (!page) {
    return existsSync(join(SITE, "public", clean))
      ? undefined
      : "leads to a page that does not exist"
  }
  if (anchor && !page.anchors.has(anchor)) return `names a heading that ${page.href} does not have`
  return undefined
}

/** Links in prose: `[text](target)` and `href="target"`, outside code fences and inline code. */
function linksIn(source: string): string[] {
  const prose = source
    .replace(/\r\n?/g, "\n")
    .replace(/^```[\s\S]*?^```/gm, "")
    .replace(/`[^`\n]*`/g, "")
  return [
    ...[...prose.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)].map((m) => m[1]!),
    ...[...prose.matchAll(/\bhref=["']([^"']+)["']/g)].map((m) => m[1]!),
  ]
}

function broken(links: Iterable<readonly [from: string, link: string]>): string[] {
  const found: string[] = []
  for (const [from, link] of links) {
    const why = problem(link, from)
    if (why) found.push(`${from}: ${link} ${why}`)
  }
  return found
}

describe("internal links", () => {
  test("the checker itself tells a good link from a broken one", () => {
    expect(problem("/docs/routing#verb-methods", "/docs")).toBeUndefined()
    expect(problem("#architecture", "/docs")).toBeUndefined()
    expect(problem(`${ORIGIN}/docs/routing.md`, "/docs")).toBeUndefined()
    expect(problem("https://bun.sh/docs", "/docs")).toBeUndefined()
    expect(problem("/explorer?view=lifecycle", "/docs")).toBeUndefined()
    expect(problem("/pt-br/docs/routing#verb-methods", "/docs")).toBeUndefined()
    expect(problem("/zh-cn/learn.md", "/docs")).toBeUndefined()
    expect(problem("/pt-br/explorer", "/docs")).toContain("does not exist")
    expect(problem("/de/docs/routing", "/docs")).toContain("does not exist")
    expect(problem("/docs/routing#no-such-heading", "/docs")).toContain("heading")
    expect(problem("/docs/no-such-page", "/docs")).toContain("does not exist")
    expect(problem("routing", "/docs")).toContain("relative")
    expect(problem("/explorer?view=nope", "/docs")).toContain("view")
    expect(problem("/playground?template=nope", "/docs")).toContain("template")
  })

  test("every page and lesson source was found", () => {
    expect(pages.size).toBe(entries.length)
    expect(pages.size).toBeGreaterThan(FLAT_DOCS.length)
  })

  test("links written in the docs and lessons resolve, anchors included", () => {
    const links = [...sources].flatMap(([from, source]) =>
      linksIn(source).map((link) => [from, link] as const),
    )
    expect(links.length).toBeGreaterThan(150)
    expect(broken(links)).toEqual([])
  })

  test("no MDX file is left out of the navigation", async () => {
    const known = new Set(
      entries.map((entry) =>
        entry.kind === "lesson" ? `${entry.slug}.mdx` : `docs/${entry.slug || "index"}.mdx`,
      ),
    )
    const orphans: string[] = []
    for await (const file of new Glob("**/*.mdx").scan(join(SITE, "content"))) {
      const path = file.replaceAll("\\", "/")
      // Translations mirror these files; `i18n.test.ts` checks each has an English original.
      if (!path.startsWith("i18n/") && !known.has(path)) orphans.push(path)
    }
    expect(orphans).toEqual([])
  })

  test("related pages in the registry resolve", () => {
    const links = entries.flatMap((entry) =>
      entry.related.map(
        (related) => [entry.href, related.startsWith("/") ? related : `/docs/${related}`] as const,
      ),
    )
    expect(broken(links)).toEqual([])
  })

  test("the curriculum's reading links resolve", () => {
    const links = TRACKS.flatMap((track) =>
      track.lessons.flatMap((lesson) =>
        lesson.docs.map((doc) => [`/learn/${track.id}/${lesson.id}`, doc.href] as const),
      ),
    )
    expect(links.length).toBeGreaterThan(0)
    expect(broken(links)).toEqual([])
  })

  test("the Explorer's panels link to pages that exist", async () => {
    const nodes = (await getExplorerViews()).flatMap((view) => view.nodes)
    const links = nodes.flatMap((node) =>
      node.links
        .filter((link) => !link.external)
        .map((link) => [`/explorer (${node.id})`, link.href] as const),
    )
    expect(links.length).toBeGreaterThan(50)
    expect(broken(links)).toEqual([])
  })

  test("playground templates link to guides that exist", () => {
    const links = TEMPLATES.map(
      (template) => [`/playground (${template.id})`, template.docs] as const,
    )
    expect(broken(links)).toEqual([])
  })

  test("the sitemap lists every page once, and only pages that exist", () => {
    const urls = sitemap().map((item) => item.url)
    expect(new Set(urls).size).toBe(urls.length)
    expect(broken(urls.map((url) => ["sitemap", url] as const))).toEqual([])
    for (const entry of entries) expect(urls).toContain(`${ORIGIN}${entry.href}`)
    for (const route of ["/", "/explorer", "/playground", "/learn", "/docs/packages"]) {
      expect(urls).toContain(route === "/" ? ORIGIN : `${ORIGIN}${route}`)
    }
  })
})
