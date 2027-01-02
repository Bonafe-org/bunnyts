"use client"

/** The platform header's section tabs; the longest matching prefix is the active one. */
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useRef } from "react"
import { useUi } from "@/components/i18n/locale-context"
import { splitLocale } from "@/lib/i18n/paths"
import type { UiCopy } from "@/lib/i18n/ui/types"

export interface PlatformTab {
  /** Which entry of the dictionary's `header.tabs` names it. */
  readonly id: keyof UiCopy["header"]["tabs"]
  readonly href: string
}

export const PLATFORM_TABS: readonly PlatformTab[] = [
  { id: "docs", href: "/docs" },
  { id: "learn", href: "/learn" },
  { id: "packages", href: "/docs/packages" },
  { id: "explorer", href: "/explorer" },
  { id: "playground", href: "/playground" },
  { id: "akasha", href: "/akasha" },
]

function activeHref(pathname: string): string | undefined {
  return PLATFORM_TABS.filter(
    (tab) => pathname === tab.href || pathname.startsWith(`${tab.href}/`),
  ).sort((a, b) => b.href.length - a.href.length)[0]?.href
}

export function PlatformTabs() {
  const { copy, href } = useUi()
  const active = activeHref(splitLocale(usePathname()).path)
  const nav = useRef<HTMLElement>(null)

  // On a phone the strip scrolls sideways; keep the current section in view.
  useEffect(() => {
    nav.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [active])

  return (
    <nav ref={nav} aria-label={copy.header.sections} className="p-tabs">
      {PLATFORM_TABS.map((tab) => (
        <Link
          key={tab.href}
          href={href(tab.href)}
          aria-current={tab.href === active ? "page" : undefined}
          className="p-tab"
        >
          {copy.header.tabs[tab.id]}
        </Link>
      ))}
    </nav>
  )
}
