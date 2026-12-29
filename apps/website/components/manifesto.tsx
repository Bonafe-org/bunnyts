// The mission section: its opening header, then who BunnyTS is for, brought into focus word by word as the reader scrolls.

import { Chapter } from "./landing/chapter"
import { ScrubWords } from "./landing/scrub-words"
import { SectionHeader } from "./landing/section-header"

export function Mission() {
  return (
    <SectionHeader
      id="mission"
      scene="hero"
      circles={1}
      eyebrow="Why BunnyTS"
      title="Code you own"
      discover={{ label: "Who it is for", href: "#manifesto" }}
    >
      BunnyTS installs its components into your repository as editable TypeScript. You add only the
      ones your API needs, read what they do, and change them when you have to.
    </SectionHeader>
  )
}

export function Manifesto() {
  return (
    <Chapter id="manifesto" scene="manifesto" circles={2} screens={3} label="Who BunnyTS is for">
      <div className="landing-container landing-manifesto">
        <ScrubWords className="landing-st2 landing-manifesto-content">
          For teams that deploy on Bun, want the framework's source code in their repository, and
          want one route definition to generate a typed client, an OpenAPI spec, and MCP tools.
        </ScrubWords>
      </div>
    </Chapter>
  )
}
