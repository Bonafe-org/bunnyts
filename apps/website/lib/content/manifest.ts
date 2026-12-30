/**
 * The machine-readable index of the documentation, served at `/docs/index.json`. It is the
 * content registry written out: the same entries search and `llms.txt` are built from.
 */
import corePackage from "../../../../packages/core/package.json"
import { LOCALES } from "../locales"
import { SITE_URL } from "../site"
import { getContentEntries } from "./index"

export interface DocsManifestPage {
  readonly kind: "doc" | "package" | "lesson"
  readonly title: string
  readonly description: string
  /** The HTML page. */
  readonly url: string
  /** The same page as clean Markdown. */
  readonly markdown: string
  /** Nav group for guides, category for packages, track for lessons. */
  readonly category: string
  /** Import name, on package pages. */
  readonly packageId?: string
  /** Each heading's `id` is the fragment that links to it. */
  readonly headings: readonly {
    readonly id: string
    readonly text: string
    readonly level: 2 | 3
  }[]
  /** URLs of pages that cover neighbouring ground. */
  readonly related: readonly string[]
}

export interface DocsManifest {
  readonly name: "BunnyTS documentation"
  /** The `@bunnyts/core` version these pages describe. The docs have one version. */
  readonly version: string
  /** The commit the site was built from, when the build knows it. */
  readonly commit: string | null
  readonly site: string
  readonly llms: string
  readonly llmsFull: string
  readonly mcp: string
  /**
   * The languages the pages are published in. `pages` lists the English ones; a page's
   * address in another language is its path after `prefix`, for the HTML and the Markdown.
   */
  readonly languages: readonly {
    readonly code: string
    /** BCP 47 tag, as in the page's `lang` and `hreflang`. */
    readonly tag: string
    readonly name: string
    /** Empty for English. */
    readonly prefix: string
  }[]
  readonly counts: Readonly<Record<DocsManifestPage["kind"], number>>
  readonly pages: readonly DocsManifestPage[]
}

export async function buildDocsManifest(): Promise<DocsManifest> {
  const entries = await getContentEntries()
  const docsHref = new Map(
    entries.filter((entry) => entry.kind !== "lesson").map((entry) => [entry.slug, entry.href]),
  )
  const pages = entries.map((entry): DocsManifestPage => ({
    kind: entry.kind,
    title: entry.title,
    description: entry.description,
    url: `${SITE_URL}${entry.href}`,
    markdown: `${SITE_URL}${entry.markdownHref}`,
    category: entry.category,
    ...(entry.packageId && { packageId: entry.packageId }),
    headings: entry.sections.map(({ id, heading, level }) => ({ id, text: heading, level })),
    related: entry.related.flatMap((target) => {
      // Guides and packages name docs slugs; lessons name site paths.
      const href = entry.kind === "lesson" ? target : docsHref.get(target)
      return href ? [`${SITE_URL}${href}`] : []
    }),
  }))
  const count = (kind: DocsManifestPage["kind"]) =>
    pages.filter((page) => page.kind === kind).length

  return {
    name: "BunnyTS documentation",
    version: corePackage.version,
    commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
    site: SITE_URL,
    llms: `${SITE_URL}/llms.txt`,
    llmsFull: `${SITE_URL}/llms-full.txt`,
    mcp: `${SITE_URL}/mcp`,
    languages: LOCALES.map(({ code, tag, name }) => ({
      code,
      tag,
      name,
      prefix: code === "en" ? "" : `/${code}`,
    })),
    counts: { doc: count("doc"), package: count("package"), lesson: count("lesson") },
    pages,
  }
}
