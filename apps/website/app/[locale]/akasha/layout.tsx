import type { ReactNode } from "react"
import { PlatformHeader } from "@/components/platform/platform-header"
import { routeLocale } from "@/lib/i18n/params"

export default async function LocalizedAkashaLayout({
  children,
  params,
}: {
  readonly children: ReactNode
  readonly params: Promise<{ readonly locale: string }>
}) {
  const locale = routeLocale((await params).locale)
  return (
    <div className="platform min-h-screen">
      <PlatformHeader locale={locale} />
      <main id="content" className="pt-16">
        {children}
      </main>
    </div>
  )
}
