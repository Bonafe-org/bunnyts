// The developer-experience section header: what one route table gives you, in the README's own terms.

import { PillLink } from "./landing/pill-link"
import { SectionHeader } from "./landing/section-header"

export function DeveloperExperience() {
  return (
    <SectionHeader
      id="developer-experience"
      scene="ecosystem"
      circles={8}
      eyebrow="Developer experience"
      title="One route table"
      action={
        <PillLink href="/docs" dot>
          Documentation
        </PillLink>
      }
      discover={{ label: "Community", href: "#community" }}
    >
      OpenAPI specs, typed RPC clients, OpenTelemetry spans and MCP servers are generated from the
      same route definitions, validated with any Standard Schema library and served by Bun.serve.
    </SectionHeader>
  )
}
