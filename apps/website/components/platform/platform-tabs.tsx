"use client"

/** The platform header's section tabs; the longest matching prefix is the active one. */
import Link from "next/link"
import { usePathname } from "next/navigation"

export interface PlatformTab {
  readonly label: string
  readonly href: string
}

export const PLATFORM_TABS: readonly PlatformTab[] = [
  { label: "Docs", href: "/docs" },
  { label: "Packages", href: "/docs/packages" },
  { label: "Explorer", href: "/explorer" },
]

function activeHref(pathname: string): string | undefined {
  return PLATFORM_TABS.filter(
    (tab) => pathname === tab.href || pathname.startsWith(`${tab.href}/`),
  ).sort((a, b) => b.href.length - a.href.length)[0]?.href
}

export function PlatformTabs() {
  const active = activeHref(usePathname())
  return (
    <nav aria-label="Sections" className="p-tabs">
      {PLATFORM_TABS.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.href === active ? "page" : undefined}
          className="p-tab"
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  )
}
