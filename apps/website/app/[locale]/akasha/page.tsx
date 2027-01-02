import type { Metadata } from "next"
import { AkashaPageView, akashaMetadata } from "@/app/_views/akasha-page"
import { routeLocale } from "@/lib/i18n/params"

interface PageProps {
  readonly params: Promise<{ readonly locale: string }>
}

export const dynamic = "force-static"

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  return akashaMetadata(routeLocale((await params).locale))
}

export default async function LocalizedAkashaPage({ params }: PageProps) {
  return <AkashaPageView locale={routeLocale((await params).locale)} />
}
