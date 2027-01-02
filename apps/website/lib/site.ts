import type { Metadata } from "next"

export const SITE_URL = "https://bunnyts.bonafe.org"
export const SITE_NAME = "BunnyTS"
/** The project BunnyTS is built on, as the footer names it. */
export const UPSTREAM_NAME = "HyperJS"
export const UPSTREAM_URL = "https://hyperjs.ai/"
export const UPSTREAM_REPO_URL = "https://github.com/pontusab/hyper"
/** The studio that built the site; credited in the footer. */
export const DESIGNER_NAME = "Bonafé"
export const DESIGNER_URL = "https://github.com/Bonafe-org"
export const REPO_URL = "https://github.com/Bonafe-org/bunnyts"

/** Same copy as the hero headline and description in `components/hero.tsx`. */
export const HOME_HEADLINE = "Build high-performance APIs with code you own"
export const HOME_TITLE = `${SITE_NAME} — ${HOME_HEADLINE}`
export const DESCRIPTION =
  "A Bun-native TypeScript framework. Add only the components you need, customize the source, and compile your API to a native binary."

/** Slug of the homepage card rendered by `app/og/[slug]/route.tsx`. */
export const HOME_OG_SLUG = "home"

export const OG_IMAGE = {
  url: `/og/${HOME_OG_SLUG}`,
  width: 1200,
  height: 630,
  alt: HOME_TITLE,
}

export function absoluteUrl(path: string): string {
  return path === "/" ? SITE_URL : `${SITE_URL}${path}`
}

/**
 * Metadata for a single page. Next merges `openGraph` and `twitter` shallowly, so
 * each page has to restate the full objects or it inherits the homepage's URL and title.
 */
export function pageMetadata({
  title,
  description,
  path,
  markdownPath,
  ogImage,
  languages,
}: {
  readonly title: string
  readonly description: string
  readonly path: string
  readonly markdownPath?: string
  readonly ogImage?: { readonly url: string; readonly alt: string }
  /** The same page in each language, `hreflang` tag to absolute URL. */
  readonly languages?: Readonly<Record<string, string>>
}): Metadata {
  const socialTitle = `${title} · ${SITE_NAME}`
  const image = ogImage
    ? { url: ogImage.url, width: 1200, height: 630, alt: ogImage.alt }
    : OG_IMAGE
  return {
    title,
    description,
    alternates: {
      canonical: absoluteUrl(path),
      ...(markdownPath ? { types: { "text/markdown": absoluteUrl(markdownPath) } } : {}),
      ...(languages ? { languages } : {}),
    },
    openGraph: {
      title: socialTitle,
      description,
      type: "article",
      url: absoluteUrl(path),
      siteName: SITE_NAME,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: socialTitle,
      description,
      images: [image],
    },
  }
}
