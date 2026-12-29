import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { benchmarkMarkdown } from "./benchmark-table"
import { DOCS_NAV, type DocNavItem, FLAT_DOCS, normalizeSlug, relatedDocs } from "./docs"
import { DESCRIPTION, HOME_HEADLINE, SITE_URL } from "./site"

const DOCS_DIR = join(process.cwd(), "content", "docs")

interface ParsedMdx {
  readonly title: string
  readonly description: string
  readonly related: readonly string[]
  readonly body: string
}

function parseFrontmatter(source: string): ParsedMdx {
  const normalized = source.replace(/\r\n?/g, "\n")
  if (!normalized.startsWith("---\n")) {
    return { title: "", description: "", related: [], body: normalized.trim() }
  }
  const endIdx = normalized.indexOf("\n---\n", 4)
  if (endIdx === -1) {
    return { title: "", description: "", related: [], body: normalized.trim() }
  }
  const fm = normalized.slice(4, endIdx)
  const body = normalized.slice(endIdx + 5).trim()
  let title = ""
  let description = ""
  let related: readonly string[] = []
  for (const line of fm.split("\n")) {
    const colon = line.indexOf(":")
    if (colon === -1) continue
    const key = line.slice(0, colon).trim()
    const val = line
      .slice(colon + 1)
      .trim()
      .replace(/^["']|["']$/g, "")
    if (key === "title") title = val
    else if (key === "description") description = val
    else if (key === "related") {
      related = val
        .replace(/^\[|\]$/g, "")
        .split(",")
        .map((slug) => slug.trim())
        .filter(Boolean)
    }
  }
  return { title, description, related, body }
}

/**
 * Converts MDX custom components into clean, token-efficient Markdown
 * suitable for LLM ingestion and clipboard copying.
 */
function mdxToCleanMarkdown(source: string, heading?: string): string {
  const { title: ownTitle, description, related, body } = parseFrontmatter(source)
  const title = heading ?? ownTitle

  let cleaned = body
    // Expand <CreateCommand command="..." /> into a plain bash fence.
    .replace(
      /<CreateCommand\s+command="([^"]+)"\s*\/>/g,
      (_m, cmd: string) => `\`\`\`bash\n${cmd}\n\`\`\``,
    )
    .replace(/<CreateCommand\s*\/>/g, "```bash\nbun create bunnyts app\n```")
    // Expand <AgentToolSetup /> into concise setup instructions.
    .replace(
      /<AgentToolSetup\s*\/>/g,
      [
        "```bash",
        "# Install BunnyTS agent rules (AGENTS.md)",
        "bunx bunny add agent-rules",
        "",
        "# Connect the hosted registry MCP server (any MCP client: https://bunnyts.bonafe.org/mcp)",
        "grok mcp add --transport http bunny https://bunnyts.bonafe.org/mcp",
        "claude mcp add --transport http bunny https://bunnyts.bonafe.org/mcp",
        "```",
      ].join("\n"),
    )
    .replace(/<BenchmarkTable\s*\/>/g, () => benchmarkMarkdown())
    // Unwrap <HumanOnly> and <AgentOnly> tags cleanly.
    .replace(/<\/?(?:HumanOnly|AgentOnly)>/g, "")
    // Convert <Callout title="..." ...>...</Callout> into a Markdown blockquote.
    .replace(
      /<Callout(?:\s+[^>]*?title="([^"]+)"[^>]*)?[^>]*>([\s\S]*?)<\/Callout>/g,
      (_m, calloutTitle: string | undefined, inner: string) => {
        const text = inner
          .trim()
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean)
          .join(" ")
        return calloutTitle ? `> **${calloutTitle}**: ${text}` : `> ${text}`
      },
    )
    // Strip code fence title="..." metadata attributes for clean raw Markdown.
    .replace(/```(\w+)\s+title="[^"]+"/g, "```$1")
    .replace(/```(\w+)\s+\{[\d,\s-]+\}/g, "```$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim()

  const header: string[] = []
  if (title) header.push(`# ${title}`)
  if (description) header.push("", `> ${description}`)
  if (header.length > 0) {
    cleaned = `${header.join("\n")}\n\n${cleaned}`
  }
  const links = relatedDocs(related).map(
    (item) => `- [${item.title}](${SITE_URL}${docMarkdownHref(item.slug)})`,
  )
  if (links.length > 0) cleaned = `${cleaned}\n\n## Related\n\n${links.join("\n")}`
  return `${cleaned}\n`
}

/** Package pages keep the import name next to the display name: `JWT auth (@bunnyts/auth-jwt)`. */
function markdownTitle(item: DocNavItem): string {
  return item.packageId ? `${item.title} (${item.packageId})` : item.title
}

export async function readDocMarkdown(slugParts?: readonly string[]): Promise<string | null> {
  const slug = normalizeSlug(slugParts)
  const item = FLAT_DOCS.find((d) => d.slug === slug)
  if (!item) return null

  const file = slug === "" ? "index.mdx" : `${slug}.mdx`
  try {
    const raw = await readFile(join(DOCS_DIR, file), "utf8")
    return mdxToCleanMarkdown(raw, item.packageId && markdownTitle(item))
  } catch {
    return null
  }
}

export function docMarkdownHref(slug: string): string {
  return slug === "" ? "/docs.md" : `/docs/${slug}.md`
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
    "- Hosted registry MCP server (JSON-RPC 2.0): `https://bunnyts.bonafe.org/mcp`",
    "- Complete docs bundle in a single file: `https://bunnyts.bonafe.org/llms-full.txt`",
    "- Every documentation page is available as clean Markdown by appending `.md` to its URL.",
    "",
    "## Core conventions",
    "",
    "- Default-export `new Bunny()` in `src/app.ts` so Bun auto-serves without calling `.listen()`.",
    "- Always return through `@bunnyts/core` response helpers (`ok`, `created`, `notFound`, `noContent`, etc.).",
    "- Always validate route `params`, `query`, `body`, and `headers` with a Standard Schema library (`valibot`, `zod`, `arktype`).",
    "- Verify changes with `bun check && bun test` using in-process `app.fetch(new Request(...))` tests.",
  ]

  for (const group of DOCS_NAV) {
    // Package categories reuse two guide group names ("Core", "Integrations").
    const heading = group.section === "packages" ? `Packages: ${group.title}` : group.title
    lines.push("", `## ${heading}`, "")
    for (const item of group.items) {
      const mdPath = docMarkdownHref(item.slug)
      const file = item.slug === "" ? "index.mdx" : `${item.slug}.mdx`
      let desc = ""
      try {
        const raw = await readFile(join(DOCS_DIR, file), "utf8")
        desc = parseFrontmatter(raw).description
      } catch {
        // Ignore missing description
      }
      lines.push(
        desc
          ? `- [${markdownTitle(item)}](${SITE_URL}${mdPath}): ${desc}`
          : `- [${markdownTitle(item)}](${SITE_URL}${mdPath})`,
      )
    }
  }

  return `${lines.join("\n")}\n`
}

export async function buildLlmsFullTxt(): Promise<string> {
  const sections: string[] = [
    "# BunnyTS — Complete Documentation",
    "",
    "> Complete Markdown documentation for BunnyTS and all official packages. Source index: https://bunnyts.bonafe.org/llms.txt",
  ]

  for (const item of FLAT_DOCS) {
    const slugParts = item.slug === "" ? [] : item.slug.split("/")
    const md = await readDocMarkdown(slugParts)
    if (!md) continue
    sections.push(
      "",
      "---",
      "",
      `<!-- Source: ${SITE_URL}${docMarkdownHref(item.slug)} -->`,
      "",
      md.trim(),
    )
  }

  return `${sections.join("\n")}\n`
}
