"use client"

// The site header: logo, section links, a scroll progress line on the landing page, and a full-screen menu on small screens.

import { Navbar } from "@heroui-pro/react/navbar"
import { useRouter } from "next/navigation"
import { type RefObject, useEffect, useRef, useState } from "react"
import { scrollToElement } from "@/lib/landing-motion"
import { REPO_URL } from "@/lib/site"
import { BunnyLogo } from "./brand-assets"
import { PillLink } from "./landing/pill-link"

interface NavLink {
  readonly label: string
  readonly href: string
}

/** Chapters of the landing page, in scroll order. */
const SECTION_LINKS: readonly NavLink[] = [
  { label: "Performance", href: "#benchmarks" },
  { label: "Get started", href: "#get-started" },
  { label: "Ecosystem", href: "#modules" },
]

const SITE_LINKS: readonly NavLink[] = [
  { label: "Docs", href: "/docs" },
  { label: "Packages", href: "/docs/packages" },
]

/** The id of the landing chapter currently under the middle of the viewport. */
function useActiveSection(enabled: boolean): string | null {
  const [active, setActive] = useState<string | null>(null)

  useEffect(() => {
    if (!enabled) return
    const sections = SECTION_LINKS.flatMap(
      ({ href }) => document.getElementById(href.slice(1)) ?? [],
    )
    const visible = new Set<string>()
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id)
          else visible.delete(entry.target.id)
        }
        setActive(sections.find((section) => visible.has(section.id))?.id ?? null)
      },
      { rootMargin: "-50% 0px -50% 0px" },
    )
    for (const section of sections) observer.observe(section)
    return () => observer.disconnect()
  }, [enabled])

  return active
}

/**
 * Keeps `--nav-line-end` at the right edge of the last section link, so the progress line
 * stops where the menu's last word ends. Without visible links the line runs the full width.
 */
function useProgressLineEnd(progressRef: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const progress = progressRef.current
    const nav = progress?.parentElement
    if (!enabled || !progress || !nav) return
    const measure = () => {
      const last = [...nav.querySelectorAll<HTMLElement>(".site-nav-link")].at(-1)
      const end = last?.getBoundingClientRect().right ?? 0
      if (end > 0) progress.style.setProperty("--nav-line-end", `${Math.round(end)}px`)
      else progress.style.removeProperty("--nav-line-end")
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(nav)
    document.fonts?.ready.then(measure)
    return () => observer.disconnect()
  }, [progressRef, enabled])
}

export function Letterhead({ bordered = false }: { readonly bordered?: boolean } = {}) {
  const router = useRouter()
  const landing = !bordered
  const active = useActiveSection(landing)
  const [menuOpen, setMenuOpen] = useState(false)
  const progressRef = useRef<HTMLSpanElement>(null)
  useProgressLineEnd(progressRef, landing)
  const links = landing ? SECTION_LINKS : []

  const navigate = (href: string) => {
    setMenuOpen(false)
    const target = href.startsWith("#") ? document.getElementById(href.slice(1)) : null
    if (target) {
      scrollToElement(target)
      history.replaceState(null, "", href)
    } else {
      router.push(href)
    }
  }

  return (
    <Navbar
      position="static"
      maxWidth="full"
      height="4rem"
      navigate={navigate}
      isMenuOpen={menuOpen}
      onMenuOpenChange={setMenuOpen}
      data-rounded=""
      data-bordered={bordered ? "" : undefined}
      className="site-nav"
    >
      {landing ? (
        <span ref={progressRef} className="site-nav-progress" aria-hidden="true">
          <span className="site-nav-progress-fill" />
        </span>
      ) : null}
      <Navbar.Header className="site-nav-header">
        <Navbar.Brand>
          <BunnyLogo />
        </Navbar.Brand>

        <Navbar.Content className="site-nav-links">
          {links.map(({ label, href }) => (
            <Navbar.Item
              key={href}
              href={href}
              isCurrent={href === `#${active}`}
              className="site-nav-link"
            >
              {label}
            </Navbar.Item>
          ))}
        </Navbar.Content>

        <Navbar.Spacer />

        <Navbar.Content className="site-nav-actions">
          {SITE_LINKS.map(({ label, href }) => (
            <PillLink key={href} href={href} size="sm">
              {label}
            </PillLink>
          ))}
          <PillLink href={REPO_URL} size="sm" dot>
            GitHub
          </PillLink>
        </Navbar.Content>
        <Navbar.MenuToggle className="site-nav-toggle" srLabel="Menu" />
      </Navbar.Header>

      <Navbar.Menu className="site-nav-menu">
        <p className="landing-st4">Menu</p>
        {[...links, ...SITE_LINKS].map(({ label, href }) => (
          <Navbar.MenuItem key={href} href={href} className="site-nav-menu-item">
            {label}
          </Navbar.MenuItem>
        ))}
        <Navbar.MenuItem
          href={REPO_URL}
          target="_blank"
          rel="noreferrer"
          className="site-nav-menu-item"
        >
          GitHub
        </Navbar.MenuItem>
      </Navbar.Menu>
    </Navbar>
  )
}
