import { compileMDX } from "next-mdx-remote/rsc"
import type { ReactElement } from "react"
import rehypeSlug from "rehype-slug"
import remarkGfm from "remark-gfm"
import { mdxComponents } from "@/components/mdx-components"
import { CATEGORY_ORDER, categoryOf } from "../../../packages/cli/src/ui/categories"
import { readLocalizedSource, type TranslationState } from "./i18n/content"
import { localizeMdxLinks } from "./i18n/paths"
import { uiCopy } from "./i18n/ui"
import { DEFAULT_LOCALE, type LocaleCode } from "./locales"
import { packageId, packageTitle } from "./package-titles"

export interface DocNavItem {
  readonly slug: string
  readonly title: string
  readonly href: string
  readonly icon?: string
  /** Set on package pages: the name used in imports and install commands. */
  readonly packageId?: string
}

export interface DocNavGroup {
  readonly title: string
  /** Guides and package reference are two sidebars; the current page decides which one shows. */
  readonly section: "guides" | "packages"
  readonly items: readonly DocNavItem[]
}

const PACKAGES = [
  "agent-rules",
  "api-key",
  "arcjet",
  "auth",
  "auth-jwt",
  "basic-auth",
  "better-auth",
  "billing",
  "cache",
  "circuit-breaker",
  "clerk",
  "cli",
  "client",
  "client-effect",
  "compress",
  "context-storage",
  "cors",
  "create-bunnyts",
  "cron",
  "csp",
  "dev-mcp",
  "effect",
  "effect-otel",
  "env",
  "etag",
  "evlog",
  "flags",
  "health",
  "idempotency",
  "inngest",
  "ip-filter",
  "langchain",
  "langgraph",
  "langsmith",
  "lint",
  "llms-txt",
  "log",
  "mcp",
  "msgpack",
  "oauth",
  "openapi",
  "openapi-arktype",
  "openapi-valibot",
  "openapi-zod",
  "otel",
  "polar",
  "posthog",
  "proxy",
  "rate-limit",
  "sentry",
  "session",
  "static",
  "stripe",
  "subscribe",
  "supabase",
  "testing",
  "timing",
  "trpc",
  "upstash",
  "webhook",
  "workos",
] as const

function packageItem(name: string): DocNavItem {
  return {
    slug: `packages/${name}`,
    title: packageTitle(name),
    href: `/docs/packages/${name}`,
    icon: name,
    packageId: packageId(name),
  }
}

/**
 * Packages grouped by the CLI's categories (`bunny list` shows the same groups), core first
 * and the rest alphabetical by display name.
 */
const PACKAGE_NAV: readonly DocNavGroup[] = CATEGORY_ORDER.map((category) => ({
  title: category,
  section: "packages" as const,
  items: ["core", ...PACKAGES]
    .filter((name) => categoryOf(name) === category)
    .map(packageItem)
    .sort((a, b) =>
      a.icon === "core" ? -1 : b.icon === "core" ? 1 : a.title.localeCompare(b.title, "en"),
    ),
})).filter((group) => group.items.length > 0)

const GUIDE_NAV: readonly Omit<DocNavGroup, "section">[] = [
  {
    title: "Getting Started",
    items: [
      { slug: "", title: "Introduction", href: "/docs" },
      { slug: "quick-start", title: "Quick Start", href: "/docs/quick-start" },
      { slug: "cli", title: "CLI", href: "/docs/cli" },
      { slug: "comparison", title: "Comparison", href: "/docs/comparison" },
      { slug: "benchmarks", title: "Benchmarks", href: "/docs/benchmarks" },
      {
        slug: "migrating-from-hyper",
        title: "Migrating from Hyper",
        href: "/docs/migrating-from-hyper",
      },
    ],
  },
  {
    title: "Core",
    items: [
      { slug: "routing", title: "Routing", href: "/docs/routing" },
      { slug: "context", title: "Context & Responses", href: "/docs/context" },
      { slug: "validation", title: "Validation", href: "/docs/validation" },
      { slug: "middleware", title: "Middleware & Lifecycle", href: "/docs/middleware" },
      { slug: "errors", title: "Error Handling", href: "/docs/errors" },
    ],
  },
  {
    title: "Production",
    items: [
      { slug: "security", title: "Security Defaults", href: "/docs/security" },
      { slug: "testing", title: "Testing", href: "/docs/testing" },
      { slug: "deploy", title: "Build & Deploy", href: "/docs/deploy" },
    ],
  },
  {
    title: "Hosting",
    items: [
      { slug: "hosting", title: "Overview", href: "/docs/hosting" },
      { slug: "hosting/fly", title: "Fly.io", href: "/docs/hosting/fly" },
      { slug: "hosting/railway", title: "Railway", href: "/docs/hosting/railway" },
      { slug: "hosting/render", title: "Render", href: "/docs/hosting/render" },
      { slug: "hosting/unkey", title: "Unkey", href: "/docs/hosting/unkey" },
      { slug: "hosting/vercel", title: "Vercel", href: "/docs/hosting/vercel" },
      { slug: "hosting/docker", title: "Docker & VPS", href: "/docs/hosting/docker" },
    ],
  },
  {
    title: "Ecosystem",
    items: [
      { slug: "client", title: "Typed Client", href: "/docs/client" },
      { slug: "nextjs", title: "Next.js", href: "/docs/nextjs" },
      { slug: "desktop", title: "Desktop", href: "/docs/desktop" },
      { slug: "expo", title: "Expo", href: "/docs/expo" },
      { slug: "openapi", title: "OpenAPI", href: "/docs/openapi" },
      { slug: "mcp", title: "MCP", href: "/docs/mcp" },
      { slug: "agents", title: "AI Agents", href: "/docs/agents" },
      { slug: "auth", title: "Auth & Sessions", href: "/docs/auth" },
      { slug: "databases", title: "Databases", href: "/docs/databases" },
      { slug: "registry", title: "Registry", href: "/docs/registry" },
    ],
  },
  {
    title: "Integrations",
    items: [
      { slug: "integrations", title: "Overview", href: "/docs/integrations" },
      {
        slug: "integrations/auth-providers",
        title: "Auth Providers",
        href: "/docs/integrations/auth-providers",
      },
      { slug: "integrations/billing", title: "Billing", href: "/docs/integrations/billing" },
      { slug: "integrations/webhooks", title: "Webhooks", href: "/docs/integrations/webhooks" },
    ],
  },
  {
    title: "Warren",
    items: [
      { slug: "warren", title: "Overview", href: "/docs/warren" },
      { slug: "warren/how-it-works", title: "How It Works", href: "/docs/warren/how-it-works" },
      { slug: "warren/compute", title: "Compute & Blood", href: "/docs/warren/compute" },
      { slug: "warren/live", title: "Live View", href: "/docs/warren/live" },
    ],
  },
  {
    title: "Akasha",
    items: [
      { slug: "akasha", title: "Overview", href: "/docs/akasha" },
      { slug: "akasha/how-it-works", title: "How It Works", href: "/docs/akasha/how-it-works" },
      {
        slug: "akasha/polyglot-and-refactoring",
        title: "Polyglot & Refactoring",
        href: "/docs/akasha/polyglot-and-refactoring",
      },
      { slug: "akasha/warren", title: "Akasha in Warren", href: "/docs/akasha/warren" },
    ],
  },
]

export const DOCS_NAV: readonly DocNavGroup[] = [
  ...GUIDE_NAV.map((group) => ({ ...group, section: "guides" as const })),
  ...PACKAGE_NAV,
]

export const FLAT_DOCS: readonly DocNavItem[] = DOCS_NAV.flatMap((g) => g.items)

const navByLocale = new Map<LocaleCode, readonly DocNavGroup[]>()

/**
 * The sidebar in a locale: group names and guide titles translated, package names and every
 * `href` as in English. Links get their locale prefix where they are rendered.
 */
export function localizedDocsNav(locale: LocaleCode): readonly DocNavGroup[] {
  if (locale === DEFAULT_LOCALE) return DOCS_NAV
  let nav = navByLocale.get(locale)
  if (!nav) {
    const { groups, titles } = uiCopy(locale).nav
    nav = DOCS_NAV.map((group) => ({
      ...group,
      title: groups[group.title] ?? group.title,
      items: group.items.map((item) =>
        item.packageId ? item : { ...item, title: titles[item.slug] ?? item.title },
      ),
    }))
    navByLocale.set(locale, nav)
  }
  return nav
}

export interface DocFrontmatter {
  readonly title: string
  /** Search result title. Falls back to `title`, which is the visible H1. */
  readonly seoTitle: string
  readonly description: string
  /** Slugs of pages worth reading next, written as `related: [routing, middleware]`. */
  readonly related?: readonly string[]
}

export interface TocHeading {
  readonly id: string
  readonly text: string
  readonly level: 2 | 3
  /** Set when the heading sits inside `<HumanOnly>` or `<AgentOnly>`. */
  readonly audience?: "human" | "agent"
}

export interface CompiledDoc {
  readonly locale: LocaleCode
  /** Whether `content` is a translation, and whether it is current. */
  readonly translation: TranslationState
  readonly slug: string
  readonly href: string
  readonly group: string
  readonly section: DocNavGroup["section"]
  readonly packageId?: string
  readonly frontmatter: DocFrontmatter
  readonly content: ReactElement
  readonly toc: readonly TocHeading[]
  readonly related: readonly DocNavItem[]
  readonly prev: DocNavItem | null
  readonly next: DocNavItem | null
}

/**
 * Matches github-slugger / rehype-slug heading ids so TOC anchor links
 * resolve cleanly to the rendered heading elements.
 */
function slugifyHeading(text: string): string {
  return (
    text
      .toLowerCase()
      .trim()
      .replace(/`([^`]+)`/g, "$1")
      .replace(/[^\p{L}\p{N}\s_-]/gu, "")
      // One hyphen per space: github-slugger keeps both when punctuation between them is dropped.
      .replace(/\s/g, "-")
  )
}

export function extractToc(source: string): TocHeading[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n")
  const headings: TocHeading[] = []
  const seen = new Map<string, number>()
  let inFence = false
  let audience: TocHeading["audience"]
  let inFrontmatter = lines[0]?.trim() === "---"
  let i = inFrontmatter ? 1 : 0

  while (i < lines.length) {
    const line = lines[i] ?? ""
    if (inFrontmatter) {
      if (line.trim() === "---") inFrontmatter = false
      i += 1
      continue
    }
    if (/^```/.test(line)) {
      inFence = !inFence
      i += 1
      continue
    }
    if (!inFence) {
      const block = /^<(\/?)(Human|Agent)Only>/.exec(line)
      if (block) audience = block[1] ? undefined : block[2] === "Human" ? "human" : "agent"
      const m = /^(#{2,3})\s+(.+)$/.exec(line)
      if (m?.[1] && m[2]) {
        const level = m[1].length as 2 | 3
        const text = m[2]
          .replace(/`([^`]+)`/g, "$1")
          .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
          .trim()
        const base = slugifyHeading(text)
        const count = seen.get(base) ?? 0
        seen.set(base, count + 1)
        const id = count === 0 ? base : `${base}-${count}`
        headings.push({ id, text, level, audience })
      }
    }
    i += 1
  }
  return headings
}

interface MdastNode {
  readonly type: string
  readonly meta?: string | null
  data?: { hProperties?: Record<string, unknown> }
  readonly children?: readonly MdastNode[]
}

/**
 * Copies fenced code meta onto the `<code>` element for `MdxPre`: `title="src/app.ts"` as
 * `data-title` (the panel's filename) and `{2,5-7}` as `data-lines` (lines to mark).
 */
function remarkCodeTitle() {
  const walk = (node: MdastNode): void => {
    if (node.type === "code" && typeof node.meta === "string") {
      const match = /title="([^"]+)"/.exec(node.meta)
      if (match?.[1]) {
        node.data ??= {}
        node.data.hProperties ??= {}
        node.data.hProperties["data-title"] = match[1]
      }
      const lines = /\{[\d,\s-]+\}/.exec(node.meta)
      if (lines) {
        node.data ??= {}
        node.data.hProperties ??= {}
        node.data.hProperties["data-lines"] = lines[0]
      }
    }
    if (node.children) {
      for (const child of node.children) walk(child)
    }
  }
  return (tree: MdastNode) => {
    walk(tree)
  }
}

export function normalizeSlug(parts?: readonly string[]): string {
  if (!parts || parts.length === 0) return ""
  return parts.join("/")
}

export function findNavEntry(
  slug: string,
  locale: LocaleCode = DEFAULT_LOCALE,
): {
  readonly item: DocNavItem
  readonly group: string
  readonly section: DocNavGroup["section"]
  readonly prev: DocNavItem | null
  readonly next: DocNavItem | null
} | null {
  const nav = localizedDocsNav(locale)
  const flat = nav.flatMap((group) => group.items)
  const idx = flat.findIndex((d) => d.slug === slug)
  if (idx === -1) return null
  const item = flat[idx]!
  const group = nav.find((g) => g.items.some((i) => i.slug === slug))
  return {
    item,
    group: group?.title ?? "Docs",
    section: group?.section ?? "guides",
    prev: idx > 0 ? (flat[idx - 1] ?? null) : null,
    next: idx < flat.length - 1 ? (flat[idx + 1] ?? null) : null,
  }
}

/** Resolves `related` slugs to nav items; unknown slugs are dropped here and fail `seo.test.ts`. */
export function relatedDocs(
  slugs: unknown,
  locale: LocaleCode = DEFAULT_LOCALE,
): readonly DocNavItem[] {
  if (!Array.isArray(slugs)) return []
  const flat = localizedDocsNav(locale).flatMap((group) => group.items)
  return slugs.flatMap((slug) => flat.find((doc) => doc.slug === slug) ?? [])
}

interface HastNode {
  readonly type: string
  readonly tagName?: string
  properties?: Record<string, unknown>
  readonly children?: readonly HastNode[]
}

/**
 * Gives the `h2` and `h3` elements the ids listed, in order. A translated page uses the
 * English page's ids, so an anchor is the same address in every language.
 */
function rehypeHeadingIds(ids: readonly string[]) {
  return (tree: HastNode) => {
    let index = 0
    const walk = (node: HastNode): void => {
      if (node.type === "element" && (node.tagName === "h2" || node.tagName === "h3")) {
        const id = ids[index]
        index += 1
        if (id) {
          node.properties ??= {}
          node.properties.id = id
        }
      }
      if (node.children) {
        for (const child of node.children) walk(child)
      }
    }
    walk(tree)
  }
}

/**
 * MDX to React with the site's components, heading ids and code-block titles. `headingIds`
 * replaces the ids generated from the headings' own text.
 */
export function compileMdxSource(
  source: string,
  headingIds?: readonly string[],
): Promise<{ content: ReactElement; frontmatter: Partial<DocFrontmatter> }> {
  return compileMDX<Partial<DocFrontmatter>>({
    source,
    components: mdxComponents,
    options: {
      parseFrontmatter: true,
      mdxOptions: {
        remarkPlugins: [remarkGfm, remarkCodeTitle],
        rehypePlugins: headingIds ? [rehypeSlug, [rehypeHeadingIds, headingIds]] : [rehypeSlug],
      },
    },
  })
}

/**
 * A translated page's headings with the English page's ids. The translation checker keeps
 * the two lists the same length; if they are not, the translation keeps its own ids.
 */
export function translatedToc(translated: string, english: string): TocHeading[] {
  const own = extractToc(translated)
  const source = extractToc(english)
  if (own.length !== source.length) return own
  return own.map((heading, index) => ({ ...heading, id: source[index]?.id ?? heading.id }))
}

export async function compileDoc(
  slugParts?: readonly string[],
  locale: LocaleCode = DEFAULT_LOCALE,
): Promise<CompiledDoc | null> {
  const slug = normalizeSlug(slugParts)
  const nav = findNavEntry(slug, locale)
  if (!nav) return null

  const file = slug === "" ? "index.mdx" : `${slug}.mdx`
  let localized: Awaited<ReturnType<typeof readLocalizedSource>>
  try {
    localized = await readLocalizedSource("docs", file, locale)
  } catch {
    return null
  }
  const isTranslation = localized.state === "translated" || localized.state === "behind"
  const toc = isTranslation
    ? translatedToc(localized.source, localized.english)
    : extractToc(localized.source)
  const { content, frontmatter } = await compileMdxSource(
    localizeMdxLinks(localized.source, locale),
    isTranslation ? toc.map((heading) => heading.id) : undefined,
  )

  return {
    locale,
    translation: localized.state,
    slug,
    href: nav.item.href,
    group: nav.group,
    section: nav.section,
    packageId: nav.item.packageId,
    frontmatter: {
      title: nav.item.packageId ? nav.item.title : (frontmatter.title ?? nav.item.title),
      seoTitle: frontmatter.seoTitle ?? frontmatter.title ?? nav.item.title,
      description: frontmatter.description ?? "",
    },
    content,
    toc,
    related: relatedDocs(frontmatter.related, locale),
    prev: nav.prev,
    next: nav.next,
  }
}
