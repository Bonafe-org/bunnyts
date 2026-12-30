import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { benchmarkMarkdown } from "./benchmark-table"
import { contentDir } from "./content-dir"
import { type DocNavItem, FLAT_DOCS, normalizeSlug, relatedDocs } from "./docs"
import { SITE_URL } from "./site"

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
 * suitable for LLM ingestion and clipboard copying. `heading` and `summary` replace the
 * frontmatter's title and description, for pages that keep them elsewhere.
 */
export function mdxToCleanMarkdown(source: string, heading?: string, summary?: string): string {
  const { title: ownTitle, description: ownDescription, related, body } = parseFrontmatter(source)
  const title = heading ?? ownTitle
  const description = summary ?? ownDescription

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
export function markdownTitle(item: DocNavItem): string {
  return item.packageId ? `${item.title} (${item.packageId})` : item.title
}

export async function readDocMarkdown(slugParts?: readonly string[]): Promise<string | null> {
  const slug = normalizeSlug(slugParts)
  const item = FLAT_DOCS.find((d) => d.slug === slug)
  if (!item) return null

  const file = slug === "" ? "index.mdx" : `${slug}.mdx`
  try {
    const raw = await readFile(join(contentDir("docs"), file), "utf8")
    return mdxToCleanMarkdown(raw, item.packageId && markdownTitle(item))
  } catch {
    return null
  }
}

export function docMarkdownHref(slug: string): string {
  return slug === "" ? "/docs.md" : `/docs/${slug}.md`
}
