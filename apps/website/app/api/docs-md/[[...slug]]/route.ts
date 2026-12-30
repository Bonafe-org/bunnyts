import { FLAT_DOCS, findNavEntry, normalizeSlug } from "@/lib/docs"
import { readDocMarkdown } from "@/lib/docs-raw"
import { markdownResponse } from "@/lib/markdown-response"

export const dynamic = "force-static"
export const dynamicParams = false

export function generateStaticParams() {
  return FLAT_DOCS.map((doc) => ({
    slug: doc.slug === "" ? [] : doc.slug.split("/"),
  }))
}

export async function GET(
  _req: Request,
  context: { readonly params: Promise<{ readonly slug?: string[] }> },
): Promise<Response> {
  const { slug } = await context.params
  const markdown = await readDocMarkdown(slug)
  const entry = findNavEntry(normalizeSlug(slug))
  return markdownResponse(markdown, entry && entry.item.href)
}
