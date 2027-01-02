import { ArrowUpRight } from "lucide-react"
import Link from "next/link"
import { BrandAssetsButton, BunnyLogo } from "./brand-assets"
import type { FooterCopy, MotionCopy } from "@/lib/landing-copy"
import { en } from "@/lib/landing-copy/en"
import { DEFAULT_LOCALE, type LocaleCode, landingPath } from "@/lib/locales"
import {
  DESIGNER_NAME,
  DESIGNER_URL,
  REPO_URL,
  UPSTREAM_NAME,
  UPSTREAM_REPO_URL,
  UPSTREAM_URL,
} from "@/lib/site"
import { MotionToggle } from "./landing/motion-toggle"
import { GitHubMark } from "./github-mark"
import { ThemeToggle } from "./theme-toggle"
import { localizedPath } from "@/lib/i18n/paths"

function footerGroups(copy: FooterCopy, locale: LocaleCode) {
  return [
    {
      id: "framework",
      title: copy.framework,
      links: [
        [copy.docs, localizedPath(locale, "/docs")],
        [copy.packages, localizedPath(locale, "/docs/packages")],
        [copy.comparison, localizedPath(locale, "/docs/comparison")],
        [copy.benchmarks, localizedPath(locale, "/docs/benchmarks")],
        [copy.examples, `${landingPath(locale)}#examples`],
      ],
    },
    {
      id: "agents",
      title: copy.agents,
      links: [
        [copy.agentRules, localizedPath(locale, "/docs/packages/agent-rules")],
        ["llms.txt", "/llms.txt"],
        ["llms-full.txt", "/llms-full.txt"],
        [copy.registryMcp, "/mcp"],
      ],
    },
    {
      id: "community",
      title: copy.community,
      links: [
        ["GitHub", REPO_URL],
        [copy.issues, `${REPO_URL}/issues`],
        [copy.migrating, localizedPath(locale, "/docs/migrating-from-hyper")],
      ],
    },
  ] as const
}

/**
 * Shared by the landing page and the docs. `immersive` lets the landing canvas show through.
 * The text is English unless a translated landing page passes its own.
 */
export function Footer({
  immersive = false,
  copy = en.footer,
  motion = en.motion,
  locale = DEFAULT_LOCALE,
}: {
  readonly immersive?: boolean
  readonly copy?: FooterCopy
  readonly motion?: MotionCopy
  readonly locale?: LocaleCode
} = {}) {
  const [beforeStudio = "", afterStudio = ""] = copy.builtBy.split("{studio}")
  const [beforeUpstream = "", afterUpstream = ""] = copy.builtOn.split("{upstream}")
  return (
    <footer className="site-footer" data-immersive={immersive ? "" : undefined}>
      <div className="landing-shell site-footer-grid">
        <div className="site-footer-brand">
          <BunnyLogo href={landingPath(locale)} />
          <p className="site-footer-tagline">{copy.tagline}</p>
        </div>
        <nav aria-label={copy.navLabel} className="site-footer-nav">
          {footerGroups(copy, locale).map(({ id, title, links }) => (
            <div key={id} className="site-footer-group">
              <h2 className="site-footer-heading">{title}</h2>
              {links.map(([label, href]) => (
                <Link
                  key={href}
                  href={href}
                  target={href.startsWith("https:") ? "_blank" : undefined}
                  rel={href.startsWith("https:") ? "noreferrer" : undefined}
                  className="site-footer-link group"
                >
                  {label}
                  {href.startsWith("https:") && (
                    <ArrowUpRight className="link-arrow size-3.5 opacity-50" />
                  )}
                </Link>
              ))}
              {id === "community" && <BrandAssetsButton label={copy.brandAssets} />}
            </div>
          ))}
        </nav>
      </div>
      <div className="landing-shell site-footer-legal">
        <span>
          © {new Date().getFullYear()} BunnyTS · MIT · {beforeStudio}
          <a href={DESIGNER_URL} target="_blank" rel="noreferrer" className="underline">
            {DESIGNER_NAME}
          </a>
          {afterStudio} {beforeUpstream}
          <a href={UPSTREAM_URL} target="_blank" rel="noreferrer" className="underline">
            {UPSTREAM_NAME}
          </a>{" "}
          <a
            href={UPSTREAM_REPO_URL}
            target="_blank"
            rel="noreferrer"
            aria-label={`${UPSTREAM_NAME} — GitHub`}
            className="site-footer-mark-link"
          >
            <GitHubMark className="site-footer-mark" />
          </a>
          {afterUpstream}
        </span>
        {immersive ? <MotionToggle copy={motion} /> : <ThemeToggle />}
      </div>
    </footer>
  )
}
