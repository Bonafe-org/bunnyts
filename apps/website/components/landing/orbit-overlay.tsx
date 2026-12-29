"use client"

// Three hairline circles fixed over the canvas. Each chapter names a formation, and the circles glide into it; scrolling turns them and ticks their readouts.

import { useEffect, useRef } from "react"
import { motion, prefersReducedMotion } from "@/lib/landing-motion"

/** Degrees the first circle turns per pixel scrolled; the second counter-turns more slowly. */
const TURN_PER_PIXEL = 0.015
const COUNTER_TURN_PER_PIXEL = -0.005
/** Scroll speed (pixels per frame) that would shrink or grow the circles by their full size. */
const VELOCITY_DIVIDER = 1500
const FRAMES_PER_SECOND = 60

/** Divisors of the scroll position shown at the first circle's four marks. */
const READOUT_DIVISORS = [17, 12, 7, 19] as const

interface Step {
  readonly targets: Element | readonly Element[]
  /** Transform values, tweened over the timeline's default duration. */
  readonly to?: gsap.TweenVars
  /** Opacity runs on its own, shorter clock. */
  readonly fade?: { value: number; duration?: number; delay?: number; ease?: string }
  /** Absolute start in seconds, or an offset back from the end of what is already queued. */
  readonly at?: number | { readonly fromEnd: number }
  readonly duration?: number
  readonly stagger?: number
}

export function OrbitOverlay() {
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const [c1, c2, c3] = [...root.querySelectorAll<HTMLElement>("[data-orbit]")]
    if (!c1 || !c2 || !c3) return
    const values = [...root.querySelectorAll<HTMLElement>("[data-orbit-value]")]
    const { gsap, ScrollTrigger } = motion()

    const size = () => window.innerHeight * 0.66
    const vw = (n: number) => (n / 100) * window.innerWidth
    const vh = (n: number) => (n / 100) * window.innerHeight

    let running: gsap.core.Timeline | undefined
    let previous = 0
    let current = 0

    /** Queues steps the way the formations are written: in order, unless a step says when. */
    const play = (ease: string, duration: number, steps: readonly Step[]) => {
      running?.kill()
      const timeline = gsap.timeline()
      let end = 0
      for (const step of steps) {
        const length = step.duration ?? duration
        const start =
          step.at === undefined
            ? end
            : typeof step.at === "number"
              ? step.at
              : Math.max(0, end - step.at.fromEnd)
        if (step.to) {
          timeline.to(
            step.targets,
            { ...step.to, ease, duration: length, stagger: step.stagger ?? 0, overwrite: "auto" },
            start,
          )
        }
        if (step.fade) {
          timeline.to(
            step.targets,
            {
              opacity: step.fade.value,
              duration: step.fade.duration ?? length,
              ease: step.fade.ease ?? ease,
              overwrite: "auto",
            },
            start + (step.fade.delay ?? 0),
          )
        }
        end = Math.max(end, start + length)
      }
      running = timeline
    }

    const shown = { value: 1, duration: 0.5 }
    const formations: Record<number, () => void> = {
      // Hidden: the hero has no circles.
      0: () =>
        play("expo.out", 1, [
          { targets: c3, fade: { value: 0, duration: 0.3, ease: "none" }, at: 0 },
          { targets: c2, to: { scale: 0.5, x: 0, y: 0 }, fade: { value: 0, duration: 0.4 }, at: 0 },
          {
            targets: c1,
            to: { scale: 0.5, x: 0, y: 0 },
            fade: { value: 0, duration: 0.4 },
            at: 0.1,
          },
        ]),
      // Two circles, overlapping around the centre.
      1: () =>
        play("expo.inOut", 1.2, [
          ...(current > previous
            ? [
                { targets: c1, to: { scale: 1 }, fade: shown },
                { targets: c2, to: { scale: 1 }, fade: shown, at: 0.12 },
              ]
            : []),
          { targets: c1, to: { scale: 1, x: size() / 4, y: 0 }, fade: { value: 1 } },
          {
            targets: c2,
            to: { scale: 1, x: size() / -4, y: 0 },
            fade: { value: 1 },
            at: { fromEnd: 1.3 },
          },
        ]),
      // The pair slides left, leaving the right side to the text.
      2: () =>
        play("expo.inOut", 1.2, [
          { targets: c2, to: { scale: 1, x: vw(-10) - size() / 2, y: 0 }, fade: shown },
          { targets: c1, to: { scale: 1, x: vw(-10), y: 0 }, fade: shown, at: 0.1 },
          ...(previous > current
            ? [{ targets: c3, fade: { value: 0, duration: 0.3, ease: "none" }, at: 0 }]
            : []),
        ]),
      // All three, side by side across the screen.
      3: () =>
        play("expo.inOut", 1.2, [
          ...(previous < current
            ? [
                {
                  targets: [c1, c2, c3],
                  to: { scale: 0.85, x: size() / -1.75, y: vh(-3) },
                  fade: shown,
                  stagger: 0.05,
                },
              ]
            : []),
          {
            targets: c2,
            to: { scale: 1, x: size() / 2, y: vh(-3) },
            fade: shown,
            at: { fromEnd: 0.3 },
          },
          { targets: c1, to: { scale: 1, x: 0, y: vh(-3) }, fade: shown, at: { fromEnd: 1.1 } },
          {
            targets: c3,
            to: { scale: 1, x: size() / -2, y: vh(-3) },
            fade: shown,
            at: { fromEnd: 1.1 },
          },
        ]),
      // Back to a pair, right of centre.
      4: () =>
        play("expo.inOut", 0.9, [
          ...(previous < current
            ? [
                {
                  targets: [c1, c2, c3],
                  to: { scale: 0.85, x: 0 },
                  fade: shown,
                  stagger: 0.05,
                  at: 0,
                },
                { targets: c3, fade: { value: 0, duration: 0.1 }, at: { fromEnd: 0.1 } },
              ]
            : []),
          {
            targets: c2,
            to: { scale: 1, x: vw(5) + size() / 2, y: 0 },
            fade: shown,
            at: { fromEnd: 0.15 },
          },
          { targets: c1, to: { scale: 1, x: vw(5), y: 0 }, fade: shown, at: { fromEnd: 0.8 } },
        ]),
      // One circle, over the open half beside the right panel.
      5: () =>
        play("expo.inOut", 1.2, [
          {
            targets: c2,
            to: { scale: 1, x: vw(-25), y: 0 },
            fade: { value: 0, delay: 0.4, duration: 0.5 },
            at: 0,
          },
          { targets: c3, to: { scale: 1, x: vw(-25), y: 0 }, fade: { value: 0 }, at: 0 },
          { targets: c1, to: { scale: 1, x: vw(-25), y: 0 }, fade: shown, at: 0.05 },
        ]),
      // A pair stacked over the open half beside the left panel.
      7: () =>
        play("expo.inOut", 1.2, [
          { targets: c1, to: { scale: 1, x: vw(22), y: vh(5) }, fade: shown, at: 0 },
          {
            targets: c2,
            to: { scale: 1, x: vw(22), y: vh(5) - size() / 2 },
            fade: shown,
            at: 0,
          },
          {
            targets: c3,
            to: { scale: 1, x: vw(22), y: 0 },
            fade: { value: 0, duration: 0.5, ease: "none" },
            at: 0,
          },
        ]),
      // The closing pair, overlapping just right of centre.
      8: () =>
        play("expo.inOut", 1.2, [
          { targets: c1, to: { scale: 1, x: vw(7.5) + size() / 4, y: 0 }, fade: shown, at: 0 },
          { targets: c2, to: { scale: 1, x: vw(7.5) - size() / 4, y: 0 }, fade: shown, at: 0 },
          {
            targets: c3,
            to: { scale: 1, x: vw(7.5), y: 0 },
            fade: { value: 0, duration: 0.5, ease: "none" },
            at: 0,
          },
        ]),
    }

    const setFormation = (next: number) => {
      previous = current
      current = next
      ;(formations[next] ?? formations[0]!)()
    }

    gsap.set([c1, c2], { scale: 0.5, opacity: 0 })
    gsap.set(c3, { opacity: 0 })

    if (prefersReducedMotion()) {
      // No choreography: a still pair behind the page.
      gsap.set(c1, { scale: 1, opacity: 1, x: size() / 4 })
      gsap.set(c2, { scale: 1, opacity: 1, x: size() / -4 })
      return () => gsap.set([c1, c2, c3], { clearProps: "all" })
    }

    const settle = () => root.style.setProperty("--orbit-scale", "1")
    const triggers = [
      ...[...document.querySelectorAll<HTMLElement>("[data-circles]")].map((section) => {
        const formation = Number(section.dataset.circles)
        return ScrollTrigger.create({
          trigger: section,
          start: "top 50%",
          end: "bottom 50%",
          onEnter: () => setFormation(formation),
          onEnterBack: () => setFormation(formation),
        })
      }),
      ScrollTrigger.create({
        start: 0,
        end: "max",
        onUpdate: (self) => {
          const scrolled = self.scroll()
          for (const el of values) {
            el.textContent = String(Math.floor(scrolled / Number(el.dataset.orbitValue)))
          }
          const perFrame = self.getVelocity() / FRAMES_PER_SECOND
          root.style.setProperty("--orbit-turn", `${scrolled * TURN_PER_PIXEL}deg`)
          root.style.setProperty("--orbit-counter-turn", `${scrolled * COUNTER_TURN_PER_PIXEL}deg`)
          // Scrolling down squeezes the circles a little; scrolling up lets them swell.
          root.style.setProperty(
            "--orbit-scale",
            String(1 - (Math.abs(perFrame) / VELOCITY_DIVIDER) * self.direction),
          )
        },
      }),
    ]
    ScrollTrigger.addEventListener("scrollEnd", settle)

    return () => {
      ScrollTrigger.removeEventListener("scrollEnd", settle)
      for (const trigger of triggers) trigger.kill()
      running?.kill()
      gsap.set([c1, c2, c3], { clearProps: "all" })
    }
  }, [])

  return (
    <div ref={rootRef} data-rounded="" className="landing-orbits" aria-hidden="true">
      <div data-orbit="" className="landing-orbit landing-orbit-1">
        <div className="landing-orbit-inner">
          <div className="landing-orbit-border">
            {READOUT_DIVISORS.map((divisor) => (
              <span key={divisor} className="landing-orbit-plus">
                <span data-orbit-value={divisor} className="landing-orbit-value">
                  0
                </span>
              </span>
            ))}
          </div>
        </div>
      </div>
      <div data-orbit="" className="landing-orbit landing-orbit-2">
        <div className="landing-orbit-inner">
          <div className="landing-orbit-border">
            <span className="landing-orbit-plus" />
            <span className="landing-orbit-plus" />
          </div>
        </div>
      </div>
      <div data-orbit="" className="landing-orbit landing-orbit-3">
        <div className="landing-orbit-inner">
          <div className="landing-orbit-border" />
        </div>
      </div>
    </div>
  )
}
