"use client"

// A numbered list where one item is open at a time: scrolling through the chapter opens them in turn, and so does choosing one.

import { type ReactNode, useEffect, useId, useRef, useState } from "react"
import { motion, prefersReducedMotion } from "@/lib/landing-motion"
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
  const [inView, setInView] = useState(false)

  // The list draws itself in when its chapter takes the screen, and resets when it leaves.
  useEffect(() => {
    const chapter = rootRef.current?.closest<HTMLElement>(".landing-chapter")
    if (!chapter || prefersReducedMotion()) return
    const { ScrollTrigger } = motion()
    const trigger = ScrollTrigger.create({
      trigger: chapter,
      start: "top 45%",
      end: "bottom 45%",
      onToggle: (self) => setInView(self.isActive),
    })
    return () => trigger.kill()
  }, [])

  return (
    <div
      ref={rootRef}
      className="landing-collapses"
      data-variant={variant}
      data-inview={inView ? "" : undefined}
    >
      {items.map((item, index) => {
        const active = index === step
        const contentId = `${baseId}-${index}`
        return (
          <div
            key={item.key}
            className="landing-collapse"
            data-active={active && inView ? "" : undefined}
            style={{ "--collapse-index": index } as React.CSSProperties}
          >
            <button
              type="button"
              className="landing-collapse-title"
              aria-expanded={active && inView}
              aria-controls={contentId}
              onClick={() => select(index)}
            >
              <span className="landing-collapse-num">.{String(index + 1).padStart(2, "0")}</span>
              <span className="landing-collapse-label">{item.label}</span>
            </button>
            <div id={contentId} className="landing-collapse-content" inert={!(active && inView)}>
              <h3 className="landing-st2 landing-collapse-heading">
                <span>{item.label}</span>
              </h3>
              <div className="landing-collapse-body">{item.body}</div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
