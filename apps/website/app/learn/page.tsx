import { JsonLd } from "@/components/json-ld"
import { LearnOverview } from "@/components/learn/learn-overview"
import { FLAT_LESSONS } from "@/lib/learn/curriculum"
import { pageMetadata } from "@/lib/site"
import { docJsonLd } from "@/lib/structured-data"

export const dynamic = "force-static"

const TITLE = "Learn BunnyTS"
const DESCRIPTION =
  "Lessons that take you from an empty folder to a tested, documented API. Most run in your browser and are checked against the real framework."

export const metadata = pageMetadata({ title: TITLE, description: DESCRIPTION, path: "/learn" })

export default function LearnPage() {
  const interactive = FLAT_LESSONS.filter((lesson) => lesson.kind === "interactive").length
  return (
    <div className="l-index">
      <JsonLd data={docJsonLd({ title: TITLE, description: DESCRIPTION, path: "/learn" })} />
      <header className="l-hero">
        <h1>{TITLE}</h1>
        <p>
          {FLAT_LESSONS.length} lessons, from an empty folder to a tested, documented API.{" "}
          {interactive} of them run in your browser: you write the code, and the lesson sends real
          requests to it. The rest are steps for your own machine.
        </p>
      </header>
      <LearnOverview />
    </div>
  )
}
