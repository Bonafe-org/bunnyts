import type { ReactNode } from "react"
import { AudienceProvider } from "@/components/audience-context"
import { DocsNav } from "@/components/platform/docs-nav"
import { PlatformHeader } from "@/components/platform/platform-header"
import { DOCS_NAV } from "@/lib/docs"

export default function DocsLayout({ children }: { readonly children: ReactNode }) {
  return (
    <AudienceProvider>
      <div className="platform min-h-screen">
        <PlatformHeader />
        <DocsNav groups={DOCS_NAV} />
        <main id="content" className="pt-16 pb-16 lg:pb-0 lg:pl-64">
          {children}
        </main>
      </div>
    </AudienceProvider>
  )
}
