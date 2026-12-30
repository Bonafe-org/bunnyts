import { absoluteUrl, DESCRIPTION, REPO_URL, SITE_NAME, SITE_URL } from "./site"

const AUTHOR_ID = `${SITE_URL}/#author`
const WEBSITE_ID = `${SITE_URL}/#website`
const SOFTWARE_ID = `${SITE_URL}/#software`

const author = {
  "@type": "Organization",
  "@id": AUTHOR_ID,
  name: "Bonafé",
  url: "https://github.com/Bonafe-org",
  sameAs: ["https://github.com/Bonafe-org"],
}

/** The homepage's structured data; a translated landing page passes its own language and description. */
export function homeJsonLd({
  description = DESCRIPTION,
  inLanguage = "en",
}: {
  readonly description?: string
  readonly inLanguage?: string
} = {}) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      author,
      {
        "@type": "WebSite",
        "@id": WEBSITE_ID,
        name: SITE_NAME,
        alternateName: ["Bunny TS", "bunnyts"],
        url: SITE_URL,
        description,
        inLanguage,
        publisher: { "@id": AUTHOR_ID },
      },
      {
        "@type": "SoftwareSourceCode",
        "@id": SOFTWARE_ID,
        name: SITE_NAME,
        description,
        url: SITE_URL,
        codeRepository: REPO_URL,
        programmingLanguage: "TypeScript",
        runtimePlatform: "Bun",
        license: "https://opensource.org/license/mit",
        author: { "@id": AUTHOR_ID },
        sameAs: [REPO_URL, "https://www.npmjs.com/package/create-bunnyts"],
      },
    ],
  }
}

export function docJsonLd({
  title,
  description,
  path,
}: {
  readonly title: string
  readonly description: string
  readonly path: string
}) {
  const url = absoluteUrl(path)
  const crumbs = [
    { name: SITE_NAME, path: "/" },
    { name: "Docs", path: "/docs" },
    ...(path.startsWith("/docs/packages") ? [{ name: "Packages", path: "/docs/packages" }] : []),
  ].filter((crumb) => crumb.path !== path)

  return {
    "@context": "https://schema.org",
    "@graph": [
      author,
      {
        "@type": "TechArticle",
        "@id": `${url}#article`,
        headline: title,
        description,
        url,
        mainEntityOfPage: url,
        inLanguage: "en",
        author: { "@id": AUTHOR_ID },
        isPartOf: { "@type": "WebSite", "@id": WEBSITE_ID, name: SITE_NAME, url: SITE_URL },
        about: { "@type": "SoftwareSourceCode", "@id": SOFTWARE_ID, name: SITE_NAME },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [...crumbs, { name: title, path }].map((crumb, i) => ({
          "@type": "ListItem",
          position: i + 1,
          name: crumb.name,
          item: absoluteUrl(crumb.path),
        })),
      },
    ],
  }
}
