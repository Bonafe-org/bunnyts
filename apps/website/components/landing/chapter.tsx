"use client"

// A tall section with a pinned viewport-high stage. Its text drops in when the stage takes over and fades as it leaves.

import { type ReactNode, useEffect, useRef } from "react"
import {
  EASE_OUT,
  WORD_FROM,
  WORD_TO,
  type StageReach,
  fadeOutStage,
  motion,
  prefersReducedMotion,
  splitText,
} from "@/lib/landing-motion"
import { type SceneId, sceneIndex } from "@/lib/landing-scenes"

export function Chapter({
  id,
  scene,
  screens = 2,
  reach = "low",
  label,
  className = "",
  children,
}: {
  readonly id?: string
  readonly scene: SceneId
  /** Height in viewports. The stage stays pinned for `screens - 1` of them. */
  readonly screens?: number
  /** How high the stage's content reaches; taller content has to fade out sooner. */
  readonly reach?: StageReach
  readonly label?: string
  readonly className?: string
  readonly children: ReactNode
}) {
  const sectionRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const section = sectionRef.current
    if (!section) return
    const stage = section.querySelector<HTMLElement>(":scope > .landing-stage")
    const titles = [...section.querySelectorAll<HTMLElement>("[data-split]")]
    const fades = [...section.querySelectorAll<HTMLElement>("[data-fade]")]
    const panels = [...section.querySelectorAll<HTMLElement>("[data-panel]")]

    if (prefersReducedMotion()) {
      for (const el of [...titles, ...fades]) el.dataset.ready = ""
      return
    }

    const { gsap, ScrollTrigger } = motion()
    const context = gsap.context(() => {
      const pieces = titles.map((el) =>
        splitText(el, el.dataset.split === "chars" ? "chars" : "words"),
      )
      for (const el of fades) el.dataset.ready = ""
      const words = pieces.flat()
      // GSAP warns about empty targets, and not every chapter has every kind of element.
      if (words.length > 0) gsap.set(words, WORD_FROM)
      if (fades.length > 0) gsap.set(fades, { opacity: 0, y: 40 })
      // Blur panels wipe in from their own edge of the screen.
      const closed = (panel: HTMLElement) =>
        panel.dataset.panel === "left" ? "inset(0% 100% 0% 0%)" : "inset(0% 0% 0% 100%)"
      for (const panel of panels) gsap.set(panel, { clipPath: closed(panel) })

      const enter = () => {
        pieces.forEach((group, index) => {
          gsap.to(group, {
            ...WORD_TO,
            duration: 1.1,
            ease: EASE_OUT,
            stagger: group.length > 24 ? 0.018 : 0.06,
            delay: index * 0.12,
            overwrite: true,
          })
        })
        if (fades.length > 0)
          gsap.to(fades, {
            opacity: 1,
            y: 0,
            duration: 1,
            ease: EASE_OUT,
            stagger: 0.08,
            delay: 0.25,
            overwrite: true,
          })
        if (panels.length > 0) {
          gsap.to(panels, {
            clipPath: "inset(0% 0% 0% 0%)",
            duration: 1.3,
            ease: "expo.inOut",
            overwrite: true,
          })
        }
      }
      const leave = () => {
        if (words.length > 0) {
          gsap.to(words, { ...WORD_FROM, duration: 0.5, ease: "power2.in", overwrite: true })
        }
        if (fades.length > 0) {
          gsap.to(fades, { opacity: 0, y: 40, duration: 0.4, ease: "power2.in", overwrite: true })
        }
        for (const panel of panels) {
          gsap.to(panel, {
            clipPath: closed(panel),
            duration: 0.8,
            ease: "expo.inOut",
            overwrite: true,
          })
        }
      }

      ScrollTrigger.create({
        trigger: section,
        start: "top 45%",
        end: "bottom 45%",
        onEnter: enter,
        onEnterBack: enter,
        onLeave: leave,
        onLeaveBack: leave,
      })

      // The whole stage blurs away as its chapter ends, before it can travel up under the header.
      if (stage) fadeOutStage(stage, section, reach)
    }, section)

    return () => context.revert()
  }, [reach])

  return (
    <section
      ref={sectionRef}
      id={id}
      aria-label={label}
      data-scene={sceneIndex(scene)}
      className={`landing-chapter ${className}`}
      style={{ "--chapter-screens": screens } as React.CSSProperties}
    >
      <div className="landing-stage">{children}</div>
    </section>
  )
}
