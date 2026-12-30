// The underlined "Discover" link at the foot of a section header, with its arrow: it scrolls on to the next section.

import { ArrowDown } from "lucide-react"

export function DiscoverLink({
  href,
  children,
}: {
  readonly href: string
  readonly children: string
}) {
  return (
    <a href={href} className="landing-discover">
      <span className="landing-discover-label" data-label={children}>
        <span>{children}</span>
      </span>
      <span className="landing-discover-border" />
      <ArrowDown className="landing-discover-arrow" strokeWidth={1} aria-hidden="true" />
    </a>
  )
}
