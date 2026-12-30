"use client"

// The hero's choreography: the headline rises in on load, then trades its first half for its second as the page scrolls.

import { useEffect, useRef } from "react"
import {
  EASE_OUT,
  WORD_FROM,
  WORD_TO,
  motion,
  prefersReducedMotion,
  fadeOutStage,
  splitText,
} from "@/lib/landing-motion"

const WORD_OUT = { yPercent: -110, rotate: -3, opacity: 0 } as const

export function HeroMotion() {
  const anchorRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const section = anchorRef.current?.closest<HTMLElement>(".landing-chapter")
    const title = section?.querySelector<HTMLElement>("[data-hero-title]")
    const stage = section?.querySelector<HTMLElement>(".landing-stage")
    if (!section || !title || !stage) return
    const fades = [...section.querySelectorAll<HTMLElement>("[data-fade]")]
    const cue = section.querySelector<HTMLElement>("[data-hero-cue]")

    if (prefersReducedMotion()) {
      for (const el of [title, ...fades]) el.dataset.ready = ""
      return
    }

    const { gsap, ScrollTrigger } = motion()
    const context = gsap.context(() => {
      // Each beat is split on its own; both share one spot on the page, and the headline
      // itself carries the sentence for assistive tech.
      const beats = [...title.querySelectorAll<HTMLElement>("[data-beat]")]
      title.setAttribute("aria-label", (title.textContent ?? "").replace(/\s+/g, " ").trim())
      const [first = [], second = []] = beats.map((beat) => {
        const pieces = splitText(beat, "words")
        beat.removeAttribute("aria-label")
        beat.setAttribute("aria-hidden", "true")
        beat.classList.add("landing-hero-beat")
        return pieces
      })
      const words = [...first, ...second]
      title.dataset.ready = ""
      for (const el of fades) el.dataset.ready = ""

      gsap.set(words, WORD_FROM)
      gsap.set(fades, { opacity: 0, y: 40 })
      if (cue) gsap.set(cue, { opacity: 0, scale: 0.8 })

      let beat = -1
      const show = (next: number) => {
        if (next === beat) return
        beat = next
        const [incoming, outgoing] = next === 0 ? [first, second] : [second, first]
        // Words leave downwards when the next beat follows, and back up when the first returns.
        gsap.to(outgoing, {
          ...(next === 0 ? WORD_FROM : WORD_OUT),
          duration: 0.6,
          ease: "power2.in",
          stagger: 0.03,
          overwrite: true,
        })
        gsap.fromTo(incoming, WORD_FROM, {
          ...WORD_TO,
          duration: 1.2,
          ease: EASE_OUT,
          stagger: 0.08,
          delay: 0.3,
          overwrite: true,
        })
        // The scroll cue belongs to the first beat; the copy and the way onward to the second.
        if (cue) {
          gsap.to(cue, {
            opacity: next === 0 ? 1 : 0,
            scale: next === 0 ? 1 : 0.8,
            pointerEvents: next === 0 ? "auto" : "none",
            duration: next === 0 ? 1.2 : 0.4,
            delay: next === 0 ? 0.9 : 0,
            ease: EASE_OUT,
            overwrite: true,
          })
        }
        gsap.to(fades, {
          opacity: next === 1 ? 1 : 0,
          y: next === 1 ? 0 : 40,
          duration: next === 1 ? 1 : 0.4,
          delay: next === 1 ? 0.6 : 0,
          stagger: next === 1 ? 0.08 : 0,
          ease: next === 1 ? EASE_OUT : "power2.in",
          overwrite: true,
        })
      }

      ScrollTrigger.create({
        trigger: section,
        start: "top top",
        end: "bottom bottom",
        onUpdate: (self) => show(self.progress > 0.28 ? 1 : 0),
        onRefresh: (self) => show(self.progress > 0.28 ? 1 : 0),
      })

      fadeOutStage(stage, section)
    }, section)

    return () => context.revert()
  }, [])

  return <span ref={anchorRef} hidden />
}
