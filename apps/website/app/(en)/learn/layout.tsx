import type { ReactNode } from "react"
import { PlatformHeader } from "@/components/platform/platform-header"

export default function LearnLayout({ children }: { readonly children: ReactNode }) {
  return (
    <div className="platform min-h-screen">
      <PlatformHeader />
      <main id="content" className="pt-16">
        {children}
      </main>
    </div>
  )
}
