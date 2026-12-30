// The landing page in every language but the default, which is served at `/`.

import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { LandingPage } from "@/components/landing/landing-page"
import { landingMetadata } from "@/lib/landing-meta"
import { DEFAULT_LOCALE, PREFIXED_LOCALES, isLocaleCode } from "@/lib/locales"

export const dynamic = "force-static"
/** Only the listed languages exist: any other single-segment path is a 404. */
export const dynamicParams = false

interface Props {
  readonly params: Promise<{ readonly locale: string }>
}

export function generateStaticParams() {
  return PREFIXED_LOCALES.map(({ code }) => ({ locale: code }))
}

async function localeFrom({ params }: Props) {
  const { locale } = await params
  if (!isLocaleCode(locale) || locale === DEFAULT_LOCALE) notFound()
  return locale
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  return landingMetadata(await localeFrom(props))
}

export default async function LocalizedHomePage(props: Props) {
  return <LandingPage locale={await localeFrom(props)} />
}
