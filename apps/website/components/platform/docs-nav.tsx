"use client"

/**
 * Contextual docs navigation: guides or package reference, whichever the current page belongs
 * to. A fixed rail on desktop, a bottom sheet on small screens.
 */
import { ChevronUp, Search } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useMemo, useRef, useState } from "react"
import { useUi } from "@/components/i18n/locale-context"
import type { DocNavGroup, DocNavItem } from "@/lib/docs"
import { fill, splitLocale } from "@/lib/i18n/paths"
import { ThemeToggle } from "@/components/theme-toggle"
import { PACKAGE_ICON_PATHS } from "@/lib/package-icons"
import { REPO_URL } from "@/lib/site"

type Section = DocNavGroup["section"]

const SECTIONS: readonly { readonly id: Section; readonly href: string }[] = [
  { id: "guides", href: "/docs" },
  { id: "packages", href: "/docs/packages" },
]

const RESOURCES = [
  { label: "llms.txt", href: "/llms.txt" },
  { label: "llms-full.txt", href: "/llms-full.txt" },
  { label: "/mcp", href: "/mcp" },
  { label: "GitHub", href: REPO_URL },
] as const

function sectionOf(pathname: string): Section {
  return pathname === "/docs/packages" || pathname.startsWith("/docs/packages/")
    ? "packages"
    : "guides"
}

function PackageIcon({ name }: { readonly name: string }) {
  const path = PACKAGE_ICON_PATHS[name] ?? PACKAGE_ICON_PATHS.core
  return (
    <svg
      viewBox="0 0 28 28"
      aria-hidden="true"
      className="h-3.5 w-3.5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="square"
    >
      <path d={path} />
    </svg>
  )
}

function matches(item: DocNavItem, query: string): boolean {
  return (
    item.title.toLowerCase().includes(query) ||
    (item.packageId?.toLowerCase().includes(query) ?? false)
  )
}

function NavContent({
  groups,
  pathname,
  onNavigate,
}: {
  readonly groups: readonly DocNavGroup[]
  readonly pathname: string
  readonly onNavigate?: () => void
}) {
  const { copy, href } = useUi()
  const nav = copy.nav
  const section = sectionOf(pathname)
  const [filter, setFilter] = useState("")
  const query = section === "packages" ? filter.trim().toLowerCase() : ""

  const visible = useMemo(
    () =>
      groups
        .filter((group) => group.section === section)
        .map((group) => ({
          ...group,
          items: query ? group.items.filter((item) => matches(item, query)) : group.items,
        }))
        .filter((group) => group.items.length > 0),
    [groups, section, query],
  )

  return (
    <div className="space-y-6">
      <div className="p-segment" role="group" aria-label={nav.sectionLabel}>
        {SECTIONS.map((entry) => (
          <Link
            key={entry.id}
            href={href(entry.href)}
            onClick={onNavigate}
            aria-current={entry.id === section ? "true" : undefined}
            className="p-segment-item"
          >
            {nav[entry.id]}
          </Link>
        ))}
      </div>

      {section === "packages" ? (
        <label className="p-filter">
          <Search aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          <span className="sr-only">{nav.filterPackages}</span>
          <input
            type="search"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder={nav.filterPackages}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
      ) : null}

      <nav aria-label={nav[section]} className="space-y-6">
        {section === "packages" && !query ? (
          <Link
            href={href("/docs/packages")}
            onClick={onNavigate}
            aria-current={pathname === "/docs/packages" ? "page" : undefined}
            className="p-nav-link"
          >
            {nav.allPackages}
          </Link>
        ) : null}
        {visible.map((group) => (
          <div key={group.title}>
            <div className="p-nav-heading">{group.title}</div>
            <ul className="space-y-px">
              {group.items.map((item) => (
                <li key={item.href}>
                  <Link
                    href={href(item.href)}
                    onClick={onNavigate}
                    aria-current={pathname === item.href ? "page" : undefined}
                    title={item.packageId}
                    className="p-nav-link"
                  >
                    {item.icon ? <PackageIcon name={item.icon} /> : null}
                    <span className="truncate">{item.title}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {visible.length === 0 ? (
          <p className="p-nav-empty">{fill(nav.noPackage, { query: filter.trim() })}</p>
        ) : null}
      </nav>

      <div className="p-nav-footer">
        <div className="p-nav-heading">{nav.resources}</div>
        <div className="flex flex-wrap gap-1.5 px-3">
          {RESOURCES.map((resource) => (
            <a
              key={resource.href}
              href={resource.href}
              target="_blank"
              rel="noreferrer"
              className="p-chip"
            >
              {resource.label}
            </a>
          ))}
        </div>
      </div>
    </div>
  )
}

export function DocsNav({ groups }: { readonly groups: readonly DocNavGroup[] }) {
  const { copy } = useUi()
  const nav = copy.nav
  // Nav items carry English paths; the locale prefix is added where a link is rendered.
  const pathname = splitLocale(usePathname()).path
  const railRef = useRef<HTMLElement>(null)
  const sheetRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    sheetRef.current?.close()
    railRef.current
      ?.querySelector<HTMLElement>('[aria-current="page"]')
      ?.scrollIntoView({ block: "nearest" })
  }, [pathname])

  const current =
    groups.flatMap((group) => group.items).find((item) => item.href === pathname)?.title ??
    (pathname === "/docs/packages" ? nav.allPackages : nav.docs)

  return (
    <>
      <aside ref={railRef} className="p-rail hidden lg:block">
        <NavContent groups={groups} pathname={pathname} />
      </aside>

      <button
        type="button"
        className="p-sheet-trigger lg:hidden"
        aria-haspopup="dialog"
        onClick={() => sheetRef.current?.showModal()}
      >
        <span className="truncate">
          <span className="p-sheet-trigger-label">{nav[sectionOf(pathname)]}</span>
          {current}
        </span>
        <ChevronUp aria-hidden="true" className="h-4 w-4 shrink-0" />
      </button>

      <dialog
        ref={sheetRef}
        aria-label={nav.navigationLabel}
        className="p-sheet lg:hidden"
        onClick={(event) => {
          // A click on the backdrop lands on the dialog element itself.
          if (event.target === event.currentTarget) event.currentTarget.close()
        }}
      >
        <div className="p-sheet-body">
          <div className="p-sheet-head">
            <span>{nav.documentation}</span>
            <button type="button" onClick={() => sheetRef.current?.close()}>
              {nav.close}
            </button>
          </div>
          <NavContent
            groups={groups}
            pathname={pathname}
            onNavigate={() => sheetRef.current?.close()}
          />
          <div className="mt-6 sm:hidden">
            <ThemeToggle />
          </div>
        </div>
      </dialog>
    </>
  )
}
