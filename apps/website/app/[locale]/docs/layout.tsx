import type { ReactNode } from "react"
import { AudienceProvider } from "@/components/audience-context"
import { DocsNav } from "@/components/platform/docs-nav"
import { PlatformHeader } from "@/components/platform/platform-header"
import { localizedDocsNav } from "@/lib/docs"
import { routeLocale } from "@/lib/i18n/params"

export default async function LocalizedDocsLayout({
  children,
  params,
}: {
  readonly children: ReactNode
  readonly params: Promise<{ readonly locale: string }>
}) {
  const locale = routeLocale((await params).locale)
  return (
    <AudienceProvider>
      <div className="platform min-h-screen">
        <PlatformHeader locale={locale} />
        <DocsNav groups={localizedDocsNav(locale)} />
        <main id="content" className="pt-16 pb-16 lg:pb-0 lg:pl-64">
          {children}
        </main>
      </div>
    </AudienceProvider>
  )
}
