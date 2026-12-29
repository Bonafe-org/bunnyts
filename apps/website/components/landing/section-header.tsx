// A section's opening screen: eyebrow and large title bottom-left, a paragraph bottom-right, and the way onward underneath.

import type { ReactNode } from "react"
import type { SceneId } from "@/lib/landing-scenes"
import { Chapter } from "./chapter"
import { DiscoverLink } from "./discover-link"

export function SectionHeader({
  id,
  scene,
  circles,
  eyebrow,
  title,
  children,
  action,
  discover,
}: {
  readonly id: string
  readonly scene: SceneId
  readonly circles: number
  readonly eyebrow?: string
  readonly title: string
  /** The paragraph beside the title. */
  readonly children: string
  /** An optional call to action under the title. */
  readonly action?: ReactNode
  readonly discover: { readonly label: string; readonly href: string }
}) {
  return (
    <Chapter id={id} scene={scene} circles={circles} screens={2} label={title}>
      <div className="landing-container landing-header">
        <div className="landing-header-content">
          <div className="landing-header-title">
            {eyebrow ? (
              <span data-fade="" className="landing-st4">
                {eyebrow}
              </span>
            ) : null}
            <h2 data-split="words" className="landing-st1">
              {title}
            </h2>
          </div>
          <div className="landing-header-additional">
            <p data-fade="" className="landing-st3">
              {children}
            </p>
          </div>
        </div>
        <div className="landing-header-footer">
          <div className="landing-header-actions">
            {action ? <div data-fade="">{action}</div> : null}
          </div>
          <div data-fade="" className="landing-header-discover">
            <DiscoverLink href={discover.href}>{discover.label}</DiscoverLink>
          </div>
        </div>
      </div>
    </Chapter>
  )
}
