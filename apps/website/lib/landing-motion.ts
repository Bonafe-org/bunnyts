// Shared plumbing for the landing page's scroll narrative: GSAP registration, the Lenis handle, text splitting.

import gsap from "gsap"
import { ScrollTrigger } from "gsap/ScrollTrigger"
import type Lenis from "lenis"

let registered = false
let lenis: Lenis | undefined

/** Registers ScrollTrigger once. Called from effects only, so importing this module stays free of side effects. */
export function motion() {
  if (!registered) {
    gsap.registerPlugin(ScrollTrigger)
    registered = true
  }
  return { gsap, ScrollTrigger }
}

/**
 * Whether to skip the choreography. The root layout's head script resolves this once
 * into `data-motion`, so the stylesheet and the scripts always agree. The page is built
 * around its scroll narrative, so it only steps aside when a visitor has opted out.
 */
export function prefersReducedMotion(): boolean {
  return document.documentElement.dataset.motion !== "full"
}

export function setLenis(instance: Lenis | undefined) {
  lenis = instance
}

/** Scrolls through Lenis when it is running, so smooth scrolling and anchors never fight. */
export function scrollToY(y: number) {
  if (lenis) lenis.scrollTo(y, { duration: 1.2 })
  else window.scrollTo({ top: y, behavior: prefersReducedMotion() ? "auto" : "smooth" })
}

export function scrollToElement(el: Element) {
  scrollToY(el.getBoundingClientRect().top + window.scrollY)
}

/**
 * How high a stage's content reaches, which decides how soon it has to be gone once the
 * stage unpins and starts to travel up: `low` content sits in the bottom half of the screen,
 * `mid` starts around a third of the way down, `tall` starts right under the header.
 */
export type StageReach = "low" | "mid" | "tall"

const STAGE_EXIT: Record<StageReach, { start: string; end: string }> = {
  low: { start: "bottom 100%", end: "bottom 62%" },
  mid: { start: "bottom 106%", end: "bottom 82%" },
  tall: { start: "bottom 116%", end: "bottom 98%" },
}

/**
 * Fades and blurs a pinned stage away as its chapter ends. The stage stays sharp for as long
 * as it is pinned whenever its content allows, and is always gone before that content would
 * slide up underneath the fixed header.
 */
export function fadeOutStage(stage: HTMLElement, chapter: HTMLElement, reach: StageReach = "low") {
  const { gsap } = motion()
  gsap.fromTo(
    stage,
    { opacity: 1, filter: "blur(0px)" },
    {
      opacity: 0,
      filter: "blur(20px)",
      ease: "none",
      scrollTrigger: { trigger: chapter, ...STAGE_EXIT[reach], scrub: true },
    },
  )
}

/** Where words rest before they are revealed: below their line and slightly tilted, clipped by it. */
export const WORD_FROM = { yPercent: 110, rotate: 3, opacity: 0 } as const
export const WORD_TO = { yPercent: 0, rotate: 0, opacity: 1 } as const
export const EASE_OUT = "expo.out"

export type SplitUnit = "words" | "chars"

/**
 * Splits an element's text into inline-block spans, one per word or character, each
 * inside a per-word wrapper that clips it while it slides in.
 * The original sentence stays readable to assistive tech through `aria-label`,
 * and the element is marked `data-ready` so the pre-JS hiding rule lets go of it.
 */
export function splitText(el: HTMLElement, unit: SplitUnit): HTMLElement[] {
  const existing = el.querySelectorAll<HTMLElement>(":scope [data-piece]")
  if (existing.length > 0) return [...existing]

  const text = (el.textContent ?? "").replace(/\s+/g, " ").trim()
  el.setAttribute("aria-label", text)
  el.textContent = ""

  const pieces: HTMLElement[] = []
  const words = text.split(" ")
  words.forEach((word, index) => {
    const wordEl = document.createElement("span")
    wordEl.setAttribute("aria-hidden", "true")
    wordEl.className = "split-word"
    if (unit === "words") {
      const inner = document.createElement("span")
      inner.className = "split-piece"
      inner.dataset.piece = ""
      inner.textContent = word
      wordEl.append(inner)
      pieces.push(inner)
    } else {
      for (const char of word) {
        const charEl = document.createElement("span")
        charEl.className = "split-piece"
        charEl.dataset.piece = ""
        charEl.textContent = char
        wordEl.append(charEl)
        pieces.push(charEl)
      }
    }
    el.append(wordEl)
    if (index < words.length - 1) el.append(" ")
  })
  el.dataset.ready = ""
  return pieces
}
