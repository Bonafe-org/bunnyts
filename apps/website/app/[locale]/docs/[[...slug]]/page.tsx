import type { Metadata } from "next"
import { DocPageView, docMetadata, docStaticParams } from "@/app/_views/doc-page"
import { routeLocale, withLocales } from "@/lib/i18n/params"

interface PageProps {
  readonly params: Promise<{ readonly locale: string; readonly slug?: string[] }>
}

export const dynamic = "force-static"
export const dynamicParams = false

export function generateStaticParams() {
  return withLocales(docStaticParams())
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale, slug } = await params
  return docMetadata(slug, routeLocale(locale))
}

export default async function LocalizedDocPage({ params }: PageProps) {
  const { locale, slug } = await params
  return <DocPageView slug={slug} locale={routeLocale(locale)} />
}
