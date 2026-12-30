// The landing page's metadata in each language, and how the languages point at one another.

import type { Metadata } from "next"
import { landingCopy } from "./landing-copy"
import { DEFAULT_LOCALE, LOCALES, type LocaleCode, landingPath, localeOf } from "./locales"
import { OG_IMAGE, SITE_NAME, absoluteUrl } from "./site"

/** Every language's landing page by `hreflang`, plus the one to fall back to. */
export function landingAlternates(): Record<string, string> {
  return {
    ...Object.fromEntries(LOCALES.map(({ code, tag }) => [tag, absoluteUrl(landingPath(code))])),
    "x-default": absoluteUrl(landingPath(DEFAULT_LOCALE)),
  }
}

export function landingMetadata(locale: LocaleCode): Metadata {
  const { meta } = landingCopy(locale)
  const title = `${SITE_NAME} — ${meta.headline}`
  const url = absoluteUrl(landingPath(locale))
  return {
    title: { absolute: title },
    description: meta.description,
    alternates: { canonical: url, languages: landingAlternates() },
    openGraph: {
      title,
      description: meta.description,
      type: "website",
      url,
      siteName: SITE_NAME,
      locale: localeOf(locale).tag.replace("-", "_"),
      images: [OG_IMAGE],
    },
    twitter: { card: "summary_large_image", title, description: meta.description },
  }
}
