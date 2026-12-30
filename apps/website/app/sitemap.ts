import type { MetadataRoute } from "next"
import { FLAT_DOCS } from "@/lib/docs"
import { FLAT_LESSONS } from "@/lib/learn/curriculum"
import { absoluteUrl } from "@/lib/site"

/**
 * No `lastModified`: Vercel builds from a shallow clone, so real edit dates are not
 * available, and Google ignores the field once it stops matching actual changes.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    "/",
    "/docs/packages",
    "/explorer",
    "/playground",
    "/learn",
    ...FLAT_LESSONS.map((lesson) => lesson.href),
    ...FLAT_DOCS.map((doc) => doc.href),
  ].map((path) => ({
    url: absoluteUrl(path),
  }))
}
