/** Which site paths exist in every language, and a path's address in a given one. */
import { DEFAULT_LOCALE, isLocaleCode, type LocaleCode } from "../locales"

/** Sections published in every language. Other paths (`/explorer`, `/playground`) are English only. */
const LOCALIZED_SECTIONS = ["/docs", "/learn", "/akasha"] as const

function isLocalizedPath(path: string): boolean {
  return LOCALIZED_SECTIONS.some(
    (section) =>
      path === section ||
      path.startsWith(`${section}/`) ||
      path.startsWith(`${section}#`) ||
      path.startsWith(`${section}?`) ||
      path.startsWith(`${section}.`),
  )
}

/** `/docs/routing` in a locale: unchanged in English, `/pt-br/docs/routing` in Brazilian Portuguese. */
export function localizedPath(locale: LocaleCode, path: string): string {
  return locale === DEFAULT_LOCALE || !isLocalizedPath(path) ? path : `/${locale}${path}`
}

/** Splits `/pt-br/docs/routing` into its locale and the English path, `/docs/routing`. */
export function splitLocale(pathname: string): {
  readonly locale: LocaleCode
  readonly path: string
} {
  const [, first = "", ...rest] = pathname.split("/")
  if (first !== DEFAULT_LOCALE && isLocaleCode(first)) {
    const path = `/${rest.join("/")}`
    if (isLocalizedPath(path)) return { locale: first, path }
  }
  return { locale: DEFAULT_LOCALE, path: pathname }
}

/** Fills `{name}` placeholders in a dictionary string. */
export function fill(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in values ? String(values[name]) : whole,
  )
}

/**
 * Prefixes the internal links of a translated MDX page, outside code, so a reader stays in
 * their language. Translations keep the English targets; this is where the prefix is added.
 */
export function localizeMdxLinks(source: string, locale: LocaleCode): string {
  if (locale === DEFAULT_LOCALE) return source
  let inFence = false
  return source
    .split("\n")
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        inFence = !inFence
        return line
      }
      if (inFence) return line
      return line
        .split(/(`[^`\n]+`)/)
        .map((part) =>
          part.startsWith("`")
            ? part
            : part
                .replace(
                  /\]\((\/[^)\s]*)/g,
                  (whole, target: string) => `](${localizedPath(locale, target)}`,
                )
                .replace(
                  /href="(\/[^"]*)"/g,
                  (whole, target: string) => `href="${localizedPath(locale, target)}"`,
                ),
        )
        .join("")
    })
    .join("\n")
}
