"use client"

// Lets a visitor turn the landing page's scroll choreography off, or back on. The choice is remembered.

import { useEffect, useState } from "react"
import type { MotionCopy } from "@/lib/landing-copy"

const MOTION_STORAGE_KEY = "bunny:motion"

export function MotionToggle({ copy }: { readonly copy: MotionCopy }) {
  const [reduced, setReduced] = useState(false)

  useEffect(() => {
    setReduced(document.documentElement.dataset.motion === "reduce")
  }, [])

  const toggle = () => {
    try {
      if (reduced) localStorage.removeItem(MOTION_STORAGE_KEY)
      else localStorage.setItem(MOTION_STORAGE_KEY, "reduce")
    } catch {
      // Storage is unavailable: the page keeps its current mode.
      return
    }
    // Pinning, smooth scrolling and the canvas are all set up at load, so start over in the new mode.
    window.scrollTo(0, 0)
    window.location.reload()
  }

  return (
    <button type="button" className="site-footer-motion" aria-pressed={reduced} onClick={toggle}>
      {reduced ? copy.restore : copy.reduce}
    </button>
  )
}
