"use client"

// The hero's choreography: the headline rises in on load, then trades its first half for its second as the page scrolls.

import { useEffect, useRef } from "react"
import {
  EASE_OUT,
  WORD_FROM,
  WORD_TO,
  motion,
  prefersReducedMotion,
  splitText,
} from "@/lib/landing-motion"

/** How many leading words of the headline make up the first beat. */
const FIRST_BEAT_WORDS = 3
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
      const words = splitText(title, "words")
      // Regroup the words into two beats that share one spot on the page.
      if (!title.querySelector("[data-beat]")) {
        const beats = [document.createElement("span"), document.createElement("span")]
        beats.forEach((beat, index) => {
          beat.dataset.beat = String(index)
          beat.className = "landing-hero-beat"
          beat.setAttribute("aria-hidden", "true")
        })
        words.forEach((word, index) => {
          const beat = beats[index < FIRST_BEAT_WORDS ? 0 : 1]!
          if (beat.childNodes.length > 0) beat.append(" ")
          beat.append(word)
        })
        title.replaceChildren(...beats)
      }
      for (const el of fades) el.dataset.ready = ""
      const first = words.slice(0, FIRST_BEAT_WORDS)
      const second = words.slice(FIRST_BEAT_WORDS)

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

      gsap.to(stage, {
        opacity: 0,
        ease: "none",
        scrollTrigger: { trigger: section, start: "bottom 70%", end: "bottom 25%", scrub: true },
      })
    }, section)

    return () => context.revert()
  }, [])

  return <span ref={anchorRef} hidden />
}
