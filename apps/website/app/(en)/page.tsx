import { LandingPage } from "@/components/landing/landing-page"
import { landingMetadata } from "@/lib/landing-meta"
import { DEFAULT_LOCALE } from "@/lib/locales"

export const dynamic = "force-static"

export const metadata = landingMetadata(DEFAULT_LOCALE)

export default function HomePage() {
  return <LandingPage locale={DEFAULT_LOCALE} />
}
