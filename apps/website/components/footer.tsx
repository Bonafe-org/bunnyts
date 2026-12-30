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
import { ThemeToggle } from "./theme-toggle"

/** GitHub's mark, drawn in the text colour and sized to the line it sits in. */
function GitHubMark() {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="site-footer-mark">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  )
}

function footerGroups(copy: FooterCopy, locale: LocaleCode) {
  return [
    {
      id: "framework",
      title: copy.framework,
      links: [
        [copy.docs, "/docs"],
        [copy.packages, "/docs/packages"],
        [copy.comparison, "/docs/comparison"],
        [copy.benchmarks, "/docs/benchmarks"],
        [copy.examples, `${landingPath(locale)}#examples`],
      ],
    },
    {
      id: "agents",
      title: copy.agents,
      links: [
        [copy.agentRules, "/docs/packages/agent-rules"],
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
        [copy.migrating, "/docs/migrating-from-hyper"],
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
  const [beforeStudio = "", afterStudio = ""] = copy.designBy.split("{studio}")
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
          {afterStudio} · {beforeUpstream}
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
            <GitHubMark />
          </a>
          {afterUpstream}
        </span>
        {immersive ? <MotionToggle copy={motion} /> : <ThemeToggle />}
      </div>
    </footer>
  )
}
