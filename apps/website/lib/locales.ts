// The languages the site is published in, and how each one appears in a URL, in `lang` and `hreflang`, and in the language menu.

export interface Locale {
  /** The path segment: `/pt-br`. The default locale has none. */
  readonly code: string
  /** The BCP 47 tag, for `lang`, `hreflang` and `Intl`. */
  readonly tag: string
  /** The language's own name, as shown in the language menu. */
  readonly name: string
  /** The short label on the language button. */
  readonly short: string
}

export const LOCALES = [
  { code: "en", tag: "en", name: "English", short: "EN" },
  { code: "pt-br", tag: "pt-BR", name: "Português (Brasil)", short: "PT-BR" },
  { code: "pt", tag: "pt-PT", name: "Português (Portugal)", short: "PT" },
  { code: "zh-cn", tag: "zh-CN", name: "简体中文", short: "中文" },
  { code: "ru", tag: "ru", name: "Русский", short: "RU" },
  { code: "hi", tag: "hi", name: "हिन्दी", short: "हिन्दी" },
] as const satisfies readonly Locale[]

export type LocaleCode = (typeof LOCALES)[number]["code"]

/** English is served without a prefix: `/` rather than `/en`. */
export const DEFAULT_LOCALE: LocaleCode = "en"

/** Every locale that has a path prefix, which is all of them but the default. */
export const PREFIXED_LOCALES = LOCALES.filter((locale) => locale.code !== DEFAULT_LOCALE)

export function isLocaleCode(value: string): value is LocaleCode {
  return LOCALES.some((locale) => locale.code === value)
}

export function localeOf(code: LocaleCode): (typeof LOCALES)[number] {
  return LOCALES.find((locale) => locale.code === code) ?? LOCALES[0]
}

/** The landing page's path in a locale: `/` in English, `/pt-br` in Brazilian Portuguese. */
export function landingPath(code: LocaleCode): string {
  return code === DEFAULT_LOCALE ? "/" : `/${code}`
}

/** The locale a landing-page path is in, or `undefined` when the path is not a landing page. */
export function landingLocale(pathname: string): LocaleCode | undefined {
  const segment = pathname.replace(/^\/|\/$/g, "")
  if (segment === "") return DEFAULT_LOCALE
  return segment !== DEFAULT_LOCALE && isLocaleCode(segment) ? segment : undefined
}
