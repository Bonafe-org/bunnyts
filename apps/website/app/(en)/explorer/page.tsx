import { Explorer } from "@/components/explorer/explorer"
import { JsonLd } from "@/components/json-ld"
import { getExplorerViews, STANDALONE_APPS } from "@/lib/architecture"
import { pageMetadata, REPO_URL } from "@/lib/site"
import { docJsonLd } from "@/lib/structured-data"

export const dynamic = "force-static"

const TITLE = "Architecture Explorer"
const DESCRIPTION =
  "An interactive map of BunnyTS: every package and what it imports, and the path a request takes through core, generated from the source."

export const metadata = pageMetadata({ title: TITLE, description: DESCRIPTION, path: "/explorer" })

export default async function ExplorerPage() {
  const views = await getExplorerViews()
  return (
    <>
      <JsonLd data={docJsonLd({ title: TITLE, description: DESCRIPTION, path: "/explorer" })} />
      <h1 className="sr-only">{TITLE}</h1>
      <Explorer
        views={views}
        standalone={STANDALONE_APPS.map((app) => ({
          id: app.id,
          title: app.title,
          summary: app.summary,
          href: `${REPO_URL}/tree/main/${app.source}`,
        }))}
      />
    </>
  )
}
