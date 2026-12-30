"use client"

// Landing-page runtime: Lenis smooth scrolling in step with ScrollTrigger, and the dark theme held while it is mounted.

import Lenis from "lenis"
import { useEffect } from "react"
import { motion, prefersReducedMotion, scrollToElement, setLenis } from "@/lib/landing-motion"
import { THEME_STORAGE_KEY } from "../theme-toggle"

function storedTheme(): string | null {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY)
  } catch {
    return null
  }
}

export function SmoothScroll() {
  useEffect(() => {
    const { gsap, ScrollTrigger } = motion()
    const root = document.documentElement

    // The page is drawn for black. Docs readers on the light theme get it back when they leave.
    root.dataset.theme = "dark"
    root.classList.add("dark")
    root.classList.remove("light")

    // The nav's progress line reads this; it works with or without smooth scrolling.
    const progress = ScrollTrigger.create({
      start: 0,
      end: "max",
      onUpdate: (self) => root.style.setProperty("--scroll-progress", self.progress.toFixed(4)),
    })

    // In-page links scroll through Lenis instead of jumping.
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>(
        'a[href^="#"], a[href^="/#"]',
      )
      const hash = link?.hash
      if (!hash || hash.length < 2) return
      const target = document.getElementById(hash.slice(1))
      if (!target) return
      event.preventDefault()
      scrollToElement(target)
      history.replaceState(null, "", hash)
    }
    document.addEventListener("click", onClick)

    let lenis: Lenis | undefined
    const tick = (time: number) => lenis?.raf(time * 1000)
    if (!prefersReducedMotion()) {
      lenis = new Lenis({ lerp: 0.1, anchors: false })
      lenis.on("scroll", ScrollTrigger.update)
      gsap.ticker.add(tick)
      gsap.ticker.lagSmoothing(0)
      setLenis(lenis)
    }

    // Fonts and late images move section offsets; measure again once they settle.
    const refresh = () => ScrollTrigger.refresh()
    document.fonts?.ready.then(refresh)
    window.addEventListener("load", refresh)

    return () => {
      progress.kill()
      document.removeEventListener("click", onClick)
      window.removeEventListener("load", refresh)
      gsap.ticker.remove(tick)
      setLenis(undefined)
      lenis?.destroy()
      root.style.removeProperty("--scroll-progress")
      if (storedTheme() === "light") {
        root.dataset.theme = "light"
        root.classList.add("light")
        root.classList.remove("dark")
      }
    }
  }, [])

  return null
}
