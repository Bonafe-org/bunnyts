/** Reads the `[locale]` route segment. */
import { notFound } from "next/navigation"
import { DEFAULT_LOCALE, isLocaleCode, type LocaleCode, PREFIXED_LOCALES } from "../locales"

/** The locale of a prefixed route; anything else, `en` included, is not a page. */
export function routeLocale(value: string): LocaleCode {
  if (!isLocaleCode(value) || value === DEFAULT_LOCALE) notFound()
  return value
}

/** Every prefixed locale combined with every set of the route's other params. */
export function withLocales<T extends object>(
  params: readonly T[],
): (T & { readonly locale: string })[] {
  return PREFIXED_LOCALES.flatMap((locale) =>
    params.map((entry) => ({ ...entry, locale: locale.code })),
  )
}
