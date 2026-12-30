// The developer-experience section header: what one route table gives you, in the README's own terms.

import type { LandingCopy } from "@/lib/landing-copy"
import { PillLink } from "./landing/pill-link"
import { SectionHeader } from "./landing/section-header"

export function DeveloperExperience({
  copy,
}: {
  readonly copy: LandingCopy["developerExperience"]
}) {
  return (
    <SectionHeader
      id="developer-experience"
      scene="ecosystem"
      eyebrow={copy.eyebrow}
      title={copy.title}
      action={
        <PillLink href="/docs" dot>
          {copy.action}
        </PillLink>
      }
      discover={{ label: copy.discover, href: "#community" }}
    >
      {copy.body}
    </SectionHeader>
  )
}
