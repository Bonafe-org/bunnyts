import { PackagesPageView, packagesMetadata } from "@/app/_views/packages-page"

export const dynamic = "force-static"

export const metadata = packagesMetadata("en")

export default function PackagesPage() {
  return <PackagesPageView locale="en" />
}
