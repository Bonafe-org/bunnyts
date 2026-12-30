import { LearnPageView, learnMetadata } from "@/app/_views/learn-pages"

export const dynamic = "force-static"

export const metadata = learnMetadata("en")

export default function LearnPage() {
  return <LearnPageView locale="en" />
}
