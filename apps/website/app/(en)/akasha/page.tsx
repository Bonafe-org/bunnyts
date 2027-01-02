import { AkashaPageView, akashaMetadata } from "@/app/_views/akasha-page"
import { DEFAULT_LOCALE } from "@/lib/locales"

export const dynamic = "force-static"

export const metadata = akashaMetadata(DEFAULT_LOCALE)

export default function AkashaPage() {
  return <AkashaPageView locale={DEFAULT_LOCALE} />
}
