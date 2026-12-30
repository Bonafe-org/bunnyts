"use client"

/** "On this page": a sticky right rail on wide screens, a disclosure above the article below. */
import { useEffect, useMemo, useState } from "react"
import type { TocHeading } from "@/lib/docs"
import { useAudience } from "./audience-context"
import { useUi } from "./i18n/locale-context"

function useVisibleHeadings(all: readonly TocHeading[]): readonly TocHeading[] {
  const { audience } = useAudience()
  return useMemo(
    () => all.filter((h) => h.audience === undefined || h.audience === audience),
    [all, audience],
  )
}

function useActiveHeading(headings: readonly TocHeading[]): string {
  const [activeId, setActiveId] = useState<string>(headings[0]?.id ?? "")

  useEffect(() => {
    const elements = headings
      .map((h) => document.getElementById(h.id))
      .filter((el): el is HTMLElement => el !== null)
    if (elements.length === 0) return

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveId(entry.target.id)
            break
          }
        }
      },
      { rootMargin: "-80px 0px -70% 0px", threshold: 0 },
    )

    for (const el of elements) observer.observe(el)
    return () => observer.disconnect()
  }, [headings])

  return activeId
}

function TocList({
  headings,
  activeId,
  onNavigate,
}: {
  readonly headings: readonly TocHeading[]
  readonly activeId: string
  readonly onNavigate?: () => void
}) {
  return (
    <ul className="p-toc-list">
      {headings.map((h) => (
        <li key={h.id}>
          <a
            href={`#${h.id}`}
            onClick={onNavigate}
            aria-current={activeId === h.id ? "location" : undefined}
            className={`p-toc-link ${h.level === 3 ? "pl-5" : "pl-3"}`}
          >
            {h.text}
          </a>
        </li>
      ))}
    </ul>
  )
}

export function DocsToc({ headings: all }: { readonly headings: readonly TocHeading[] }) {
  const headings = useVisibleHeadings(all)
  const activeId = useActiveHeading(headings)
  const { onThisPage } = useUi().copy.doc
  if (headings.length === 0) return null

  return (
    <aside
      aria-label={onThisPage}
      className="sticky top-24 hidden max-h-[calc(100vh-7rem)] w-52 shrink-0 overflow-y-auto xl:block"
    >
      <div className="p-nav-heading !px-0">{onThisPage}</div>
      <TocList headings={headings} activeId={activeId} />
    </aside>
  )
}

export function DocsTocDisclosure({ headings: all }: { readonly headings: readonly TocHeading[] }) {
  const headings = useVisibleHeadings(all)
  const activeId = useActiveHeading(headings)
  const [open, setOpen] = useState(false)
  const { onThisPage } = useUi().copy.doc
  if (headings.length < 2) return null
  const active = headings.find((h) => h.id === activeId)

  return (
    <details
      className="p-toc-disclosure xl:hidden"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        <span className="p-toc-disclosure-label">{onThisPage}</span>
        <span className="truncate">{active?.text ?? headings[0]?.text}</span>
      </summary>
      <nav aria-label={onThisPage}>
        <TocList headings={headings} activeId={activeId} onNavigate={() => setOpen(false)} />
      </nav>
    </details>
  )
}
