// The landing page's opening chapter: the headline in two beats, then the positioning line, the install command and the way down.

import { CreateCommand } from "./create-command"
import { DiscoverLink } from "./landing/discover-link"
import { HeroMotion } from "./landing/hero-motion"
import { sceneIndex } from "@/lib/landing-scenes"

/**
 * The headline and description are literal text here: the page reads correctly without
 * scripts, and `HeroMotion` splits the words at runtime for the reveal.
 */
export function Hero() {
  return (
    <section
      id="home"
      aria-label="BunnyTS"
      data-scene={sceneIndex("hero")}
      data-scene-focus=""
      data-circles="0"
      className="landing-chapter landing-hero"
      style={{ "--chapter-screens": 2.5 } as React.CSSProperties}
    >
      <div className="landing-stage">
        <div className="landing-container landing-header">
          <div className="landing-header-content">
            <div className="landing-header-title">
              <h1 data-hero-title="" data-split="words" className="landing-hero-title">
                Build high-performance APIs with code you own.
              </h1>
            </div>
            <div className="landing-header-additional">
              <p data-fade="" className="landing-st3">
                A Bun-native TypeScript framework. Add only the components you need, customize the
                source, and compile your API to a native binary.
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
                />
              </div>
            </div>
            <div data-fade="" className="landing-header-discover">
              <DiscoverLink href="#mission">Discover</DiscoverLink>
            </div>
          </div>
          <a href="#mission" data-hero-cue="" data-rounded="" className="landing-scroll-cue">
            Scroll
          </a>
        </div>
      </div>
      <HeroMotion />
    </section>
  )
}
