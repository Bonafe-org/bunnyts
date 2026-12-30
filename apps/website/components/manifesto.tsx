// The mission section: its opening header, then who BunnyTS is for, brought into focus word by word as the reader scrolls.

import type { LandingCopy } from "@/lib/landing-copy"
import { Chapter } from "./landing/chapter"
import { ScrubWords } from "./landing/scrub-words"
import { SectionHeader } from "./landing/section-header"

export function Mission({ copy }: { readonly copy: LandingCopy["mission"] }) {
  return (
    <SectionHeader
      id="mission"
      scene="hero"
      eyebrow={copy.eyebrow}
      title={copy.title}
      discover={{ label: copy.discover, href: "#manifesto" }}
    >
      {copy.body}
    </SectionHeader>
  )
}

export function Manifesto({ copy }: { readonly copy: LandingCopy["manifesto"] }) {
  return (
    <Chapter id="manifesto" scene="manifesto" screens={3} reach="mid" label={copy.label}>
      <div className="landing-container landing-manifesto">
        <ScrubWords className="landing-st2 landing-manifesto-content">{copy.body}</ScrubWords>
      </div>
    </Chapter>
  )
}
