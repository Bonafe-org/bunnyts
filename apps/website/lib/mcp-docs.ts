/**
 * The documentation tools on `/mcp`: list, search and read the same pages the site serves.
 * They read the content registry, so an agent sees what search and `llms.txt` see.
 */
import { type ContentEntry, type ContentKind, getContentEntries } from "./content"
import { toSearchRecords } from "./content/search-records"
import { readDocMarkdown } from "./docs-raw"
import { readLessonMarkdown } from "./learn/markdown"
import { createSearchIndex, type SearchIndex } from "./search"
import { SITE_URL } from "./site"

export interface McpTool {
  readonly name: string
  readonly description: string
  readonly inputSchema: Record<string, unknown>
  readonly invoke: (args: Record<string, unknown>) => Promise<unknown>
}

/** An error whose message is written for the caller and safe to send. */
export function rpcError(code: number, message: string): Error & { code: number } {
  return Object.assign(new Error(message), { code })
}

/**
 * What to tell the caller about a failure. Only errors raised with `rpcError` were written
 * for them; anything else could name a file or an internal detail, so it is logged here and
 * answered without its message.
 */
export function errorForCaller(error: unknown): { code: number; message: string } {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown }
  if (typeof code === "number" && typeof message === "string") return { code, message }
  console.error("mcp: unexpected error", error)
  return { code: -32603, message: "internal error" }
}

const KINDS: readonly ContentKind[] = ["doc", "package", "lesson"]
const MAX_QUERY_CHARS = 200
const MAX_PATH_CHARS = 300
const DEFAULT_HITS = 8
const MAX_HITS = 12

let searchIndex: Promise<SearchIndex> | undefined

function getSearchIndex(): Promise<SearchIndex> {
  searchIndex ??= getContentEntries().then((entries) => createSearchIndex(toSearchRecords(entries)))
  return searchIndex
}

function summary(entry: ContentEntry) {
  return {
    kind: entry.kind,
    title: entry.title,
    ...(entry.packageId && { packageId: entry.packageId }),
    description: entry.description,
    category: entry.category,
    url: `${SITE_URL}${entry.href}`,
    markdown: `${SITE_URL}${entry.markdownHref}`,
  }
}

function kindArgument(value: unknown): ContentKind | undefined {
  if (value === undefined) return undefined
  if (typeof value !== "string" || !KINDS.includes(value as ContentKind)) {
    throw rpcError(-32602, `kind must be one of: ${KINDS.join(", ")}`)
  }
  return value as ContentKind
}

/**
 * The site path a caller means: `/docs/routing`, `docs/routing.md`, or the full URL of either.
 * Only this site's own pages are ever read; the path is looked up, never fetched.
 */
export function normalizeDocPath(value: unknown): string {
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_PATH_CHARS) {
    throw rpcError(-32602, "path must be a page path such as /docs/routing")
  }
  let path = value.trim()
  if (path.startsWith(SITE_URL)) path = path.slice(SITE_URL.length)
  path = (path.split(/[?#]/)[0] ?? "").replace(/\.md$/, "").replace(/\/+$/, "")
  return path.startsWith("/") ? path : `/${path}`
}

export function docsTools(): readonly McpTool[] {
  return [
    {
      name: "listDocs",
      description:
        "List every documentation page: guides, package reference pages and lessons, each with its description, URL and Markdown URL. Pass kind to list one group.",
      inputSchema: {
        type: "object",
        properties: {
          kind: { type: "string", enum: KINDS, description: "doc (guides), package, or lesson." },
        },
        additionalProperties: false,
      },
      async invoke(args) {
        const kind = kindArgument(args.kind)
        const entries = await getContentEntries()
        return entries.filter((entry) => !kind || entry.kind === kind).map(summary)
      },
    },
    {
      name: "searchDocs",
      description:
        "Full-text search across the guides, package pages and lessons. Returns the best-matching pages and sections with a snippet and a URL to the heading. Read a result with getDoc.",
      inputSchema: {
        type: "object",
        properties: {
          q: { type: "string", description: "What to look for, such as `rate limit by user`." },
          kind: { type: "string", enum: KINDS, description: "Only search this kind of page." },
          limit: { type: "integer", minimum: 1, maximum: MAX_HITS, default: DEFAULT_HITS },
        },
        required: ["q"],
        additionalProperties: false,
      },
      async invoke(args) {
        if (typeof args.q !== "string" || !args.q.trim()) {
          throw rpcError(-32602, "q must be a non-empty string")
        }
        const kind = kindArgument(args.kind)
        const limit =
          typeof args.limit === "number" && Number.isInteger(args.limit)
            ? Math.min(Math.max(args.limit, 1), MAX_HITS)
            : DEFAULT_HITS
        const index = await getSearchIndex()
        return index
          .search(args.q.slice(0, MAX_QUERY_CHARS), kind ? { kinds: [kind] } : undefined)
          .slice(0, limit)
          .map(({ record, snippet }) => ({
            kind: record.kind,
            title: record.title,
            ...(record.heading && { heading: record.heading }),
            category: record.category,
            url: `${SITE_URL}${record.href}`,
            path: record.href.split("#")[0],
            snippet,
          }))
      },
    },
    {
      name: "getDoc",
      description:
        "Return one page as clean Markdown. path is a page path such as /docs/routing, /docs/packages/cors or /learn/build/validation (a full URL or a .md URL works too). Lessons include their exercise, checks and a solution.",
      inputSchema: {
        type: "object",
        properties: {
          path: { type: "string", description: "A path from listDocs or searchDocs." },
        },
        required: ["path"],
        additionalProperties: false,
      },
      async invoke(args) {
        const path = normalizeDocPath(args.path)
        const entries = await getContentEntries()
        const entry = entries.find((candidate) => candidate.href === path)
        if (!entry) {
          throw rpcError(-32602, `unknown page: ${path}. Use listDocs or searchDocs to find one.`)
        }
        const [, , ...rest] = entry.href.split("/")
        const markdown =
          entry.kind === "lesson"
            ? await readLessonMarkdown(rest[0] ?? "", rest[1] ?? "")
            : await readDocMarkdown(rest)
        if (markdown === null) throw rpcError(-32603, `could not read ${path}`)
        return { ...summary(entry), content: markdown }
      },
    },
  ]
}
