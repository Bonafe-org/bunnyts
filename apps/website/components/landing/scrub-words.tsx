"use client"

// A paragraph whose words come into focus one after another as its chapter is scrolled through.

import { useEffect, useRef } from "react"
import { motion, prefersReducedMotion, splitText } from "@/lib/landing-motion"

export function ScrubWords({
  className = "",
  children,
}: {
  readonly className?: string
  readonly children: string
}) {
  const ref = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    const el = ref.current
    const chapter = el?.closest<HTMLElement>(".landing-chapter")
    if (!el || !chapter) return
    if (prefersReducedMotion()) {
      el.dataset.ready = ""
      return
    }
    const { ScrollTrigger } = motion()
    const words = splitText(el, "words")
    const trigger = ScrollTrigger.create({
      trigger: chapter,
      start: "top top",
      end: "bottom bottom",
      onUpdate: (self) => {
        // The last stretch of the chapter is left for reading the finished sentence.
        const lit = Math.ceil((self.progress / 0.85) * words.length)
        words.forEach((word, index) => word.toggleAttribute("data-active", index < lit))
      },
    })
    return () => trigger.kill()
  }, [])

  return (
    <p ref={ref} data-scrub="" className={className}>
      {children}
    </p>
  )
}
