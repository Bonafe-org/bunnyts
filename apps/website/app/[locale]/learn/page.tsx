import type { Metadata } from "next"
import { LearnPageView, learnMetadata } from "@/app/_views/learn-pages"
import { routeLocale } from "@/lib/i18n/params"

interface PageProps {
  readonly params: Promise<{ readonly locale: string }>
}

export const dynamic = "force-static"

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  return learnMetadata(routeLocale((await params).locale))
}

export default async function LocalizedLearnPage({ params }: PageProps) {
  return <LearnPageView locale={routeLocale((await params).locale)} />
}
