import type { MetadataRoute } from "next"
import { FLAT_DOCS } from "@/lib/docs"
import { languageAlternates } from "@/lib/i18n/alternates"
import { localizedPath } from "@/lib/i18n/paths"
import { FLAT_LESSONS } from "@/lib/learn/curriculum"
import { LOCALES } from "@/lib/locales"
import { absoluteUrl } from "@/lib/site"

/**
 * No `lastModified`: Vercel builds from a shallow clone, so real edit dates are not
 * available, and Google ignores the field once it stops matching actual changes.
 *
 * The docs and the lessons are listed once per language, each with its `hreflang` alternates.
 * The landing page's translations are added by the landing page.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const english = ["/", "/explorer", "/playground"]
  const translated = [
    "/docs/packages",
    "/learn",
    ...FLAT_LESSONS.map((lesson) => lesson.href),
    ...FLAT_DOCS.map((doc) => doc.href),
  ]
  return [
    ...english.map((path) => ({ url: absoluteUrl(path) })),
    ...translated.flatMap((path) => {
      const alternates = { languages: languageAlternates(path) }
      return LOCALES.map((locale) => ({
        url: absoluteUrl(localizedPath(locale.code, path)),
        alternates,
      }))
    }),
  ]
}
