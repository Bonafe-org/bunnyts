/** `/<locale>/docs/<page>.md`: a docs page as Markdown, translated where a translation exists. */
import { FLAT_DOCS, findNavEntry, normalizeSlug } from "@/lib/docs"
import { readDocMarkdown } from "@/lib/docs-raw"
import { routeLocale, withLocales } from "@/lib/i18n/params"
import { localizedPath } from "@/lib/i18n/paths"
import { markdownResponse } from "@/lib/markdown-response"

export const dynamic = "force-static"
export const dynamicParams = false

export function generateStaticParams() {
  return withLocales(FLAT_DOCS.map((doc) => ({ slug: doc.slug === "" ? [] : doc.slug.split("/") })))
}

export async function GET(
  _req: Request,
  context: { readonly params: Promise<{ readonly locale: string; readonly slug?: string[] }> },
): Promise<Response> {
  const { locale: segment, slug } = await context.params
  const locale = routeLocale(segment)
  const entry = findNavEntry(normalizeSlug(slug))
  const markdown = entry ? await readDocMarkdown(slug, locale) : null
  return markdownResponse(markdown, entry && localizedPath(locale, entry.item.href))
}
