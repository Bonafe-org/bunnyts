/** `hreflang` alternates for a page that exists in every language. */
import { DEFAULT_LOCALE, LOCALES } from "../locales"
import { absoluteUrl } from "../site"
import { localizedPath } from "./paths"

/** `path` is the English path (`/docs/routing`). `x-default` is the English page. */
export function languageAlternates(path: string): Record<string, string> {
  const languages: Record<string, string> = {}
  for (const locale of LOCALES) {
    languages[locale.tag] = absoluteUrl(localizedPath(locale.code, path))
  }
  languages["x-default"] = absoluteUrl(localizedPath(DEFAULT_LOCALE, path))
  return languages
}
