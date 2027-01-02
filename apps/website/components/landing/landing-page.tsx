// The landing page in one language: every chapter, in scroll order.

import { Benchmark } from "@/components/benchmark"
import { Community, GetStarted } from "@/components/community"
import { DeveloperExperience } from "@/components/developer-experience"
import { GettingStarted, StarterExamples } from "@/components/feature-sections"
import { Footer } from "@/components/footer"
import { Hero } from "@/components/hero"
import { JsonLd } from "@/components/json-ld"
import { Letterhead } from "@/components/letterhead"
import { Manifesto, Mission } from "@/components/manifesto"
import { ModuleGrid } from "@/components/module-grid"
import { preload } from "react-dom"
import { landingCopy } from "@/lib/landing-copy"
import { LANDING_SCENES, SCENE_SIZES, sceneImage } from "@/lib/landing-scenes"
import { type LocaleCode, localeOf } from "@/lib/locales"
import { homeJsonLd } from "@/lib/structured-data"
import { SceneCanvas } from "./scene-canvas"
import { SmoothScroll } from "./smooth-scroll"

export function LandingPage({ locale }: { readonly locale: LocaleCode }) {
  const copy = landingCopy(locale)
  const { tag } = localeOf(locale)
  // The hero's backdrop is the largest thing on the first screen, and the canvas asks for it
  // only once its script runs: fetch it with the page instead.
  const hero = sceneImage(LANDING_SCENES[0])
  preload(hero.src, {
    as: "image",
    imageSrcSet: hero.srcSet,
    imageSizes: SCENE_SIZES,
    fetchPriority: "high",
  })
  return (
    // The page's own language: the shared chrome around it stays in the root layout's.
    <main className="landing" lang={tag}>
      <JsonLd data={homeJsonLd({ description: copy.meta.description, inLanguage: tag })} />
      <SmoothScroll />
      <SceneCanvas />
      <Letterhead copy={copy.nav} locale={locale} />
      <div className="landing-content">
        <Hero copy={copy.hero} description={copy.meta.description} labels={copy.labels} />
        <Mission copy={copy.mission} />
        <Manifesto copy={copy.manifesto} />
        <Benchmark copy={copy.performance} localeTag={tag} locale={locale} />
        <GettingStarted copy={copy.gettingStarted} labels={copy.labels} />
        <StarterExamples copy={copy.examples} labels={copy.labels} />
        <ModuleGrid copy={copy.ecosystem} locale={locale} />
        <DeveloperExperience copy={copy.developerExperience} locale={locale} />
        <Community copy={copy.community} />
        <GetStarted label={copy.contact} locale={locale} />
        <Footer immersive copy={copy.footer} motion={copy.motion} locale={locale} />
      </div>
    </main>
  )
}
