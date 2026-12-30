// The closing section: the community header, then one oversized link into the docs.

import Link from "next/link"
import { PillLink } from "./landing/pill-link"
import { SectionHeader } from "./landing/section-header"
import { TopFade } from "./landing/top-fade"
import { REPO_URL } from "@/lib/site"

export function Community() {
  return (
    <SectionHeader
      id="community"
      scene="ecosystem"
      title="Open source, built in the open"
      action={
        <PillLink href={REPO_URL} dot>
          GitHub
        </PillLink>
      }
      discover={{ label: "Get started", href: "#contact" }}
    >
      BunnyTS is MIT licensed and developed on GitHub. Read the source, open an issue, compare it
      with other frameworks, or follow the guide to migrate an app from Hyper.
    </SectionHeader>
  )
}

export function GetStarted() {
  return (
    <section id="contact" aria-label="Get started" className="landing-container landing-contact">
      <TopFade>
        <Link href="/docs/quick-start" className="landing-contact-link">
          <span className="landing-contact-label" data-label="Get started">
            Get started
          </span>
          <span className="landing-contact-border" />
        </Link>
      </TopFade>
    </section>
  )
}
