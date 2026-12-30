import type { Metadata } from "next"
import { PackagesPageView, packagesMetadata } from "@/app/_views/packages-page"
import { routeLocale } from "@/lib/i18n/params"

interface PageProps {
  readonly params: Promise<{ readonly locale: string }>
}

export const dynamic = "force-static"

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  return packagesMetadata(routeLocale((await params).locale))
}

export default async function LocalizedPackagesPage({ params }: PageProps) {
  return <PackagesPageView locale={routeLocale((await params).locale)} />
}
