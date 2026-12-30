// The closing section: the community header, then one oversized link into the docs.

import Link from "next/link"
import type { LandingCopy } from "@/lib/landing-copy"
import { PillLink } from "./landing/pill-link"
import { SectionHeader } from "./landing/section-header"
import { TopFade } from "./landing/top-fade"
import { REPO_URL } from "@/lib/site"
import { localizedPath } from "@/lib/i18n/paths"
import type { LocaleCode } from "@/lib/locales"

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

export function GetStarted({
  label,
  locale,
}: {
  readonly label: string
  readonly locale: LocaleCode
}) {
  return (
    <section id="contact" aria-label={label} className="landing-container landing-contact">
      <TopFade>
        <Link href={localizedPath(locale, "/docs/quick-start")} className="landing-contact-link">
          <span className="landing-contact-label" data-label={label}>
            {label}
          </span>
          <span className="landing-contact-border" />
        </Link>
      </TopFade>
    </section>
  )
}
