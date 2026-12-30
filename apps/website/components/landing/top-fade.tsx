"use client"

// Content that scrolls freely (nothing pins it) blurs away as it nears the top, so it never crosses the fixed header.

import { type ReactNode, useEffect, useRef } from "react"
import { motion, prefersReducedMotion } from "@/lib/landing-motion"

export function TopFade({ children }: { readonly children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el || prefersReducedMotion()) return
    const { gsap } = motion()
    const context = gsap.context(() => {
      gsap.fromTo(
        el,
        { opacity: 1, filter: "blur(0px)" },
        {
          opacity: 0,
          filter: "blur(20px)",
          ease: "none",
          scrollTrigger: { trigger: el, start: "top 28%", end: "top 9%", scrub: true },
        },
      )
    }, el)
    return () => context.revert()
  }, [])

  return <div ref={ref}>{children}</div>
}
