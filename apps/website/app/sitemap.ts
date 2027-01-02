import type { MetadataRoute } from "next"
import { FLAT_DOCS } from "@/lib/docs"
import { languageAlternates } from "@/lib/i18n/alternates"
import { localizedPath } from "@/lib/i18n/paths"
import { landingAlternates } from "@/lib/landing-meta"
import { FLAT_LESSONS } from "@/lib/learn/curriculum"
import { LOCALES, landingPath } from "@/lib/locales"
import { absoluteUrl } from "@/lib/site"

/**
 * No `lastModified`: Vercel builds from a shallow clone, so real edit dates are not
 * available, and Google ignores the field once it stops matching actual changes.
 *
 * The landing page, the docs, the lessons and the Akasha Lab are listed once per language, each entry with
 * its `hreflang` alternates. The Explorer and the Playground are in English only.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const landing = LOCALES.map(({ code }) => ({
    url: absoluteUrl(landingPath(code)),
    alternates: { languages: landingAlternates() },
  }))
  const english = ["/explorer", "/playground"]
  const translated = [
    "/docs/packages",
    "/learn",
    "/akasha",
    ...FLAT_LESSONS.map((lesson) => lesson.href),
    ...FLAT_DOCS.map((doc) => doc.href),
  ]
  return [
    ...landing,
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
