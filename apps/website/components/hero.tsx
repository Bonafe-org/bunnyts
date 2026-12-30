// The landing page's opening chapter: the headline in two beats, then the positioning line, the install command and the way down.

import { CreateCommand } from "./create-command"
import { DiscoverLink } from "./landing/discover-link"
import { HeroMotion } from "./landing/hero-motion"
import type { CopyLabels, LandingCopy } from "@/lib/landing-copy"
import { sceneIndex } from "@/lib/landing-scenes"

/**
 * The headline and description are plain text in the markup: the page reads correctly
 * without scripts, and `HeroMotion` splits the words of each beat at runtime for the reveal.
 */
export function Hero({
  copy,
  description,
  labels,
}: {
  readonly copy: LandingCopy["hero"]
  readonly description: string
  readonly labels: CopyLabels
}) {
  return (
    <section
      id="home"
      aria-label="BunnyTS"
      data-scene={sceneIndex("hero")}
      data-scene-focus=""
      className="landing-chapter landing-hero"
      style={{ "--chapter-screens": 2.5 } as React.CSSProperties}
    >
      <div className="landing-stage">
        <div className="landing-container landing-header">
          <div className="landing-header-content">
            <div className="landing-header-title">
              <h1 data-hero-title="" data-split="words" className="landing-hero-title">
                <span data-beat="0">{copy.lead}</span> <span data-beat="1">{copy.rest}</span>
              </h1>
            </div>
            <div className="landing-header-additional">
              <p data-fade="" className="landing-st3">
                {description}
              </p>
            </div>
          </div>
          <div className="landing-header-footer">
            <div className="landing-header-actions">
              <div data-fade="">
                <CreateCommand
                  command="bun create bunnyts"
                  location="hero"
                  className="landing-command"
                  labels={labels}
                />
              </div>
            </div>
            <div data-fade="" className="landing-header-discover">
              <DiscoverLink href="#mission">{copy.discover}</DiscoverLink>
            </div>
          </div>
          <a href="#mission" data-hero-cue="" data-rounded="" className="landing-scroll-cue">
            {copy.scroll}
          </a>
        </div>
      </div>
      <HeroMotion />
    </section>
  )
}
