"use client"

// A numbered list where one item is open at a time: scrolling through the chapter opens them in turn, and so does choosing one.

import { type ReactNode, useId, useRef } from "react"
import { useScrollSteps } from "./use-scroll-steps"

export interface CollapseItem {
  readonly key: string
  readonly label: string
  readonly body: ReactNode
}

export function Collapses({
  items,
  variant,
}: {
  readonly items: readonly CollapseItem[]
  /** `media` gives the body the remaining height (code, a terminal); `cols` lets it flow as columns. */
  readonly variant: "media" | "cols"
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const baseId = useId()
  const [step, select] = useScrollSteps(rootRef, items.length)

  return (
    <div ref={rootRef} className="landing-collapses" data-variant={variant}>
      {items.map((item, index) => {
        const active = index === step
        const contentId = `${baseId}-${index}`
        return (
          <div key={item.key} className="landing-collapse" data-active={active ? "" : undefined}>
            <button
              type="button"
              className="landing-collapse-title"
              aria-expanded={active}
              aria-controls={contentId}
              onClick={() => select(index)}
            >
              <span className="landing-collapse-num">.{String(index + 1).padStart(2, "0")}</span>
              <span className="landing-collapse-label">{item.label}</span>
            </button>
            <div id={contentId} className="landing-collapse-content" inert={!active}>
              <h3 className="landing-st2 landing-collapse-heading">{item.label}</h3>
              <div className="landing-collapse-body">{item.body}</div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
