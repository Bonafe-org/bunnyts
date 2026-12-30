"use client"

// Maps a pinned chapter's scroll progress onto a step index, and scrolls to a step on demand.

import { type RefObject, useCallback, useEffect, useState } from "react"
import { motion, prefersReducedMotion, scrollToY } from "@/lib/landing-motion"

export function useScrollSteps(ref: RefObject<HTMLElement | null>, count: number) {
  const [step, setStep] = useState(0)
  const [driven, setDriven] = useState(false)

  useEffect(() => {
    const el = ref.current?.closest<HTMLElement>(".landing-chapter")
    if (!el || prefersReducedMotion()) return
    setDriven(true)
    const { ScrollTrigger } = motion()
    const trigger = ScrollTrigger.create({
      trigger: el,
      start: "top top",
      end: "bottom bottom",
      onUpdate: (self) => {
        const position = Math.min(count - 0.0001, self.progress * count)
        setStep(Math.floor(position))
        // How far through the current step the scroll is, for progress bars drawn in CSS.
        ref.current?.style.setProperty("--step-progress", (position % 1).toFixed(3))
      },
    })
    return () => trigger.kill()
  }, [ref, count])

  /** With scroll driving the steps, selecting one scrolls to it; otherwise it is plain state. */
  const select = useCallback(
    (index: number) => {
      const el = ref.current?.closest<HTMLElement>(".landing-chapter")
      if (!el || !driven) {
        setStep(index)
        return
      }
      const top = el.getBoundingClientRect().top + window.scrollY
      const range = el.offsetHeight - window.innerHeight
      scrollToY(top + (range * (index + 0.5)) / count)
    },
    [ref, count, driven],
  )

  return [step, select] as const
}
