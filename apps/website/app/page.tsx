import type { Metadata } from "next"
import { Benchmark } from "@/components/benchmark"
import { Community, GetStarted } from "@/components/community"
import { DeveloperExperience } from "@/components/developer-experience"
import { GettingStarted, StarterExamples } from "@/components/feature-sections"
import { Footer } from "@/components/footer"
import { Hero } from "@/components/hero"
import { JsonLd } from "@/components/json-ld"
import { OrbitOverlay } from "@/components/landing/orbit-overlay"
import { SceneCanvas } from "@/components/landing/scene-canvas"
import { SmoothScroll } from "@/components/landing/smooth-scroll"
import { Letterhead } from "@/components/letterhead"
import { Manifesto, Mission } from "@/components/manifesto"
import { ModuleGrid } from "@/components/module-grid"
import { DESCRIPTION, HOME_TITLE, OG_IMAGE, SITE_NAME, SITE_URL } from "@/lib/site"
import { homeJsonLd } from "@/lib/structured-data"

export const dynamic = "force-static"

export const metadata: Metadata = {
  alternates: { canonical: SITE_URL },
  openGraph: {
    title: HOME_TITLE,
    description: DESCRIPTION,
    type: "website",
    url: SITE_URL,
    siteName: SITE_NAME,
    images: [OG_IMAGE],
  },
}

export default function HomePage() {
  return (
    <main className="landing">
      <JsonLd data={homeJsonLd()} />
      <SmoothScroll />
      <SceneCanvas />
      <OrbitOverlay />
      <Letterhead />
      <div className="landing-content">
        <Hero />
        <Mission />
        <Manifesto />
        <Benchmark />
        <GettingStarted />
        <StarterExamples />
        <ModuleGrid />
        <DeveloperExperience />
        <Community />
        <GetStarted />
        <Footer immersive />
      </div>
    </main>
  )
}
