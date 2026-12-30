import type { MetadataRoute } from "next"
import { FLAT_DOCS } from "@/lib/docs"
import { landingAlternates } from "@/lib/landing-meta"
import { FLAT_LESSONS } from "@/lib/learn/curriculum"
import { LOCALES, landingPath } from "@/lib/locales"
import { absoluteUrl } from "@/lib/site"

/**
 * No `lastModified`: Vercel builds from a shallow clone, so real edit dates are not
 * available, and Google ignores the field once it stops matching actual changes.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  // The landing page exists once per language; each entry names the others.
  const landing = LOCALES.map(({ code }) => ({
    url: absoluteUrl(landingPath(code)),
    alternates: { languages: landingAlternates() },
  }))
  const docs = [
    "/docs/packages",
    "/explorer",
    "/playground",
    "/learn",
    ...FLAT_LESSONS.map((lesson) => lesson.href),
    ...FLAT_DOCS.map((doc) => doc.href),
  ].map((path) => ({
    url: absoluteUrl(path),
  }))
  return [...landing, ...docs]
}
