// The closing section: the community header, then one oversized link into the docs.

import Link from "next/link"
import type { LandingCopy } from "@/lib/landing-copy"
import { PillLink } from "./landing/pill-link"
import { SectionHeader } from "./landing/section-header"
import { TopFade } from "./landing/top-fade"
import { REPO_URL } from "@/lib/site"

export function Community({ copy }: { readonly copy: LandingCopy["community"] }) {
  return (
    <SectionHeader
      id="community"
      scene="ecosystem"
      title={copy.title}
      action={
        <PillLink href={REPO_URL} dot>
          GitHub
        </PillLink>
      }
      discover={{ label: copy.discover, href: "#contact" }}
    >
      {copy.body}
    </SectionHeader>
  )
}

export function GetStarted({ label }: { readonly label: string }) {
  return (
    <section id="contact" aria-label={label} className="landing-container landing-contact">
      <TopFade>
        <Link href="/docs/quick-start" className="landing-contact-link">
          <span className="landing-contact-label" data-label={label}>
            {label}
          </span>
          <span className="landing-contact-border" />
        </Link>
      </TopFade>
    </section>
  )
}
