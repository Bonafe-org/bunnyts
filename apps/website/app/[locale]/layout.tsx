/** Root layout of the translated site: `/pt-br/...`, `/pt/...`, `/zh-cn/...`, `/ru/...`, `/hi/...`. */
import { notFound } from "next/navigation"
import { LocaleProvider } from "@/components/i18n/locale-context"
import { RootDocument, rootMetadata } from "@/components/root-document"
import { localizedTracks, uiCopy } from "@/lib/i18n/ui"
import { DEFAULT_LOCALE, isLocaleCode, localeOf, PREFIXED_LOCALES } from "@/lib/locales"

export const metadata = rootMetadata
export const dynamicParams = false

export function generateStaticParams() {
  return PREFIXED_LOCALES.map((locale) => ({ locale: locale.code }))
}

export default async function LocaleLayout({
  children,
  params,
}: {
  readonly children: React.ReactNode
  readonly params: Promise<{ readonly locale: string }>
}) {
  const { locale } = await params
  // English has no prefix: `/en/docs` is not a page.
  if (!isLocaleCode(locale) || locale === DEFAULT_LOCALE) notFound()
  return (
    <RootDocument lang={localeOf(locale).tag}>
      <LocaleProvider locale={locale} copy={uiCopy(locale)} tracks={localizedTracks(locale)}>
        {children}
      </LocaleProvider>
    </RootDocument>
  )
}
