/**
 * The content registry: one typed list of everything the platform can point at. Search, the
 * command palette and the machine-readable outputs all read it, so a page is described once.
 */
import { extractToc, localizedDocsNav, translatedToc } from "../docs"
import { docMarkdownHref } from "../docs-raw"
import { type LocalizedSource, readLocalizedSource } from "../i18n/content"
import { localizedTracks } from "../i18n/ui"
import { flattenTracks } from "../learn/curriculum"
import { expandPersonalParts } from "../learn/personalize"
import { DEFAULT_LOCALE, type LocaleCode } from "../locales"

export type ContentKind = "doc" | "package" | "lesson"

export interface ContentSection {
  /** Heading id, as rendered in the page. */
  readonly id: string
  readonly heading: string
  readonly level: 2 | 3
  /** Plain text of the section, without markup. */
  readonly text: string
}

export interface ContentEntry {
  readonly kind: ContentKind
  readonly slug: string
  readonly title: string
  readonly description: string
  readonly href: string
  /** The page as clean Markdown. */
  readonly markdownHref: string
  /** Nav group for guides, CLI category for packages, track for lessons. */
  readonly category: string
  /** Import name, on package pages. */
  readonly packageId?: string
  /** Docs slugs for guides and packages; site paths for lessons. */
  readonly related: readonly string[]
  /** Text before the first heading. */
  readonly intro: string
  readonly sections: readonly ContentSection[]
}

/** Reduces MDX to the words a reader would search for. */
function plainText(mdx: string): string {
  return (
    mdx
      .replace(/^```.*$/gm, "")
      .replace(/<\/?[A-Z][^>]*>/g, " ")
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      // Table rules and long comment dividers carry no words.
      .replace(/[-=─]{3,}/g, " ")
      .replace(/[`*_>|#]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  )
}

interface ParsedSource {
  readonly frontmatter: Readonly<Record<string, string>>
  readonly intro: string
  readonly sections: readonly ContentSection[]
}

/** `english` is the page a translation was made from: its heading ids are the ones rendered. */
export function parseDocSource(source: string, english?: string): ParsedSource {
  const normalized = source.replace(/\r\n?/g, "\n")
  const frontmatter: Record<string, string> = {}
  let body = normalized
  if (normalized.startsWith("---\n")) {
    const end = normalized.indexOf("\n---\n", 4)
    if (end !== -1) {
      for (const line of normalized.slice(4, end).split("\n")) {
        const colon = line.indexOf(":")
        if (colon === -1) continue
        frontmatter[line.slice(0, colon).trim()] = line
          .slice(colon + 1)
          .trim()
          .replace(/^["']|["']$/g, "")
      }
      body = normalized.slice(end + 5)
    }
  }

  // `extractToc` owns heading ids; the same walk here keeps each section's text with its id.
  const headings = english ? translatedToc(normalized, english) : extractToc(normalized)
  const chunks: string[][] = [[]]
  let inFence = false
  for (const line of body.split("\n")) {
    if (/^```/.test(line)) inFence = !inFence
    if (!inFence && /^#{2,3}\s+/.test(line)) chunks.push([])
    else chunks[chunks.length - 1]?.push(line)
  }

  return {
    frontmatter,
    intro: plainText(chunks[0]?.join("\n") ?? ""),
    sections: headings.map((heading, index) => ({
      id: heading.id,
      heading: heading.text,
      level: heading.level,
      text: plainText(chunks[index + 1]?.join("\n") ?? ""),
    })),
  }
}

function relatedSlugs(value: string | undefined): readonly string[] {
  return (value ?? "")
    .replace(/^\[|\]$/g, "")
    .split(",")
    .map((slug) => slug.trim())
    .filter(Boolean)
}

const entries = new Map<LocaleCode, Promise<readonly ContentEntry[]>>()

function parseLocalized(localized: LocalizedSource, expand = (source: string) => source) {
  const isTranslation = localized.state === "translated" || localized.state === "behind"
  return parseDocSource(
    expand(localized.source),
    isTranslation ? expand(localized.english) : undefined,
  )
}

/** `href` and `markdownHref` are English paths in every locale; callers add the prefix. */
async function loadEntries(locale: LocaleCode): Promise<readonly ContentEntry[]> {
  const result: ContentEntry[] = []
  for (const group of localizedDocsNav(locale)) {
    for (const item of group.items) {
      const file = item.slug === "" ? "index.mdx" : `${item.slug}.mdx`
      const parsed = parseLocalized(await readLocalizedSource("docs", file, locale))
      result.push({
        kind: group.section === "packages" ? "package" : "doc",
        slug: item.slug,
        // Package pages are titled by the registry, not by their frontmatter.
        title: item.packageId ? item.title : (parsed.frontmatter.title ?? item.title),
        description: parsed.frontmatter.description ?? "",
        href: item.href,
        markdownHref: docMarkdownHref(item.slug),
        category: group.title,
        packageId: item.packageId,
        related: relatedSlugs(parsed.frontmatter.related),
        intro: parsed.intro,
        sections: parsed.sections,
      })
    }
  }
  for (const lesson of flattenTracks(localizedTracks(locale))) {
    const parsed = parseLocalized(
      await readLocalizedSource("learn", `${lesson.track.id}/${lesson.id}.mdx`, locale),
      expandPersonalParts,
    )
    result.push({
      kind: "lesson",
      slug: lesson.href.slice(1),
      title: lesson.title,
      // Lessons keep their title and summary in the curriculum, not in frontmatter.
      description: lesson.summary.replaceAll("`", ""),
      href: lesson.href,
      markdownHref: `${lesson.href}.md`,
      category: lesson.track.title,
      related: lesson.docs.map((link) => link.href),
      intro: parsed.intro,
      sections: parsed.sections,
    })
  }
  return result
}

/** Every entry in a locale, read once per process. */
export function getContentEntries(
  locale: LocaleCode = DEFAULT_LOCALE,
): Promise<readonly ContentEntry[]> {
  let loaded = entries.get(locale)
  if (!loaded) {
    loaded = loadEntries(locale)
    entries.set(locale, loaded)
  }
  return loaded
}
