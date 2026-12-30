import { ArrowUpRight } from "lucide-react"
import Link from "next/link"
import { BrandAssetsButton, BunnyLogo } from "./brand-assets"
import { UPSTREAM_NAME, UPSTREAM_URL } from "@/lib/site"
import { MotionToggle } from "./landing/motion-toggle"
import { ThemeToggle } from "./theme-toggle"

const groups = [
  {
    title: "Framework",
    links: [
      ["Docs", "/docs"],
      ["Packages", "/docs/packages"],
      ["Comparison", "/docs/comparison"],
      ["Benchmarks", "/docs/benchmarks"],
      ["Examples", "/#examples"],
    ],
  },
  {
    title: "For agents",
    links: [
      ["Agent rules", "/docs/packages/agent-rules"],
      ["llms.txt", "/llms.txt"],
      ["llms-full.txt", "/llms-full.txt"],
      ["Registry MCP", "/mcp"],
    ],
  },
  {
    title: "Community",
    links: [
      ["GitHub", "https://github.com/Bonafe-org/bunnyts"],
      ["Issues", "https://github.com/Bonafe-org/bunnyts/issues"],
      ["Migrating from Hyper", "/docs/migrating-from-hyper"],
    ],
  },
] as const

/** Shared by the landing page and the docs. `immersive` lets the landing canvas show through. */
export function Footer({ immersive = false }: { readonly immersive?: boolean } = {}) {
  return (
    <footer className="site-footer" data-immersive={immersive ? "" : undefined}>
      <div className="landing-shell site-footer-grid">
        <div className="site-footer-brand">
          <BunnyLogo />
          <p className="site-footer-tagline">Build high-performance APIs with code you own.</p>
        </div>
        <nav aria-label="Footer" className="site-footer-nav">
          {groups.map(({ title, links }) => (
            <div key={title} className="site-footer-group">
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
              {title === "Community" && <BrandAssetsButton />}
            </div>
          ))}
        </nav>
      </div>
      <div className="landing-shell site-footer-legal">
        <span>
          © {new Date().getFullYear()} BunnyTS · MIT · a fork of{" "}
          <a href={UPSTREAM_URL} target="_blank" rel="noreferrer" className="underline">
            {UPSTREAM_NAME}
          </a>
        </span>
        {immersive ? <MotionToggle /> : <ThemeToggle />}
      </div>
    </footer>
  )
}
