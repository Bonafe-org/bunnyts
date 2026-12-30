"use client"

// The site header: logo, section links, a scroll progress line on the landing page, and a full-screen menu on small screens.

import { Navbar } from "@heroui-pro/react/navbar"
import { useRouter } from "next/navigation"
import { type RefObject, useEffect, useRef, useState } from "react"
import type { NavCopy } from "@/lib/landing-copy"
import { scrollToElement } from "@/lib/landing-motion"
import { DEFAULT_LOCALE, LOCALES, type LocaleCode, landingLocale, landingPath } from "@/lib/locales"
import { REPO_URL } from "@/lib/site"
import { BunnyLogo } from "./brand-assets"
import { LanguageMenu } from "./language-menu"
import { Flag } from "./flag"
import { GitHubMark } from "./github-mark"
import { PillLink } from "./landing/pill-link"
import { localizedPath } from "@/lib/i18n/paths"

interface NavLink {
  readonly label: string
  readonly href: string
}

/** Used when no translation is passed, which is every page but a translated landing page. */
const ENGLISH_NAV: NavCopy = {
  performance: "Performance",
  getStarted: "Get started",
  ecosystem: "Ecosystem",
  docs: "Docs",
  packages: "Packages",
  menu: "Menu",
  language: "Language",
}

/** Chapters of the landing page, in scroll order. */
const SECTION_IDS = ["benchmarks", "get-started", "modules"] as const

/** The id of the landing chapter currently under the middle of the viewport. */
function useActiveSection(enabled: boolean): string | null {
  const [active, setActive] = useState<string | null>(null)

  useEffect(() => {
    if (!enabled) return
    const sections = SECTION_IDS.flatMap((id) => document.getElementById(id) ?? [])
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

export function Letterhead({
  bordered = false,
  copy = ENGLISH_NAV,
  locale = DEFAULT_LOCALE,
}: {
  readonly bordered?: boolean
  /** The header's text in the page's language; English when left out. */
  readonly copy?: NavCopy
  readonly locale?: LocaleCode
} = {}) {
  const router = useRouter()
  const landing = !bordered
  const active = useActiveSection(landing)
  const [menuOpen, setMenuOpen] = useState(false)
  const progressRef = useRef<HTMLSpanElement>(null)
  useProgressLineEnd(progressRef, landing)
  const sectionLinks: readonly NavLink[] = [
    { label: copy.performance, href: "#benchmarks" },
    { label: copy.getStarted, href: "#get-started" },
    { label: copy.ecosystem, href: "#modules" },
  ]
  const siteLinks: readonly NavLink[] = [
    { label: copy.docs, href: localizedPath(locale, "/docs") },
    { label: copy.packages, href: localizedPath(locale, "/docs/packages") },
  ]
  const links = landing ? sectionLinks : []

  const navigate = (href: string) => {
    setMenuOpen(false)
    const target = href.startsWith("#") ? document.getElementById(href.slice(1)) : null
    if (target) {
      scrollToElement(target)
      history.replaceState(null, "", href)
    } else if (landingLocale(href) !== undefined) {
      // Each language's landing page sets itself up at load, so a change of language is a fresh load.
      window.location.assign(href)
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
          <BunnyLogo href={landingPath(locale)} />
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
          {siteLinks.map(({ label, href }) => (
            <PillLink key={href} href={href} size="sm">
              {label}
            </PillLink>
          ))}
          <PillLink
            href={REPO_URL}
            size="sm"
            icon={<GitHubMark className="site-nav-github-mark" />}
            aria-label="GitHub"
            className="site-nav-github"
          >
            GitHub
          </PillLink>
          {landing ? (
            <LanguageMenu locale={locale} label={copy.language} hrefFor={landingPath} />
          ) : null}
        </Navbar.Content>
        <Navbar.MenuToggle className="site-nav-toggle" srLabel={copy.menu} />
      </Navbar.Header>

      <Navbar.Menu className="site-nav-menu">
        <p className="landing-st4">{copy.menu}</p>
        {[...links, ...siteLinks].map(({ label, href }) => (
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
        {landing ? (
          <nav aria-label={copy.language} className="site-nav-languages">
            {LOCALES.map(({ code, tag, name }) => (
              <a
                key={code}
                href={landingPath(code)}
                hrefLang={tag}
                lang={tag}
                aria-current={code === locale ? "page" : undefined}
                className="site-nav-language-link"
              >
                <Flag code={code} />
                {name}
              </a>
            ))}
          </nav>
        ) : null}
      </Navbar.Menu>
    </Navbar>
  )
}
