import { JsonLd } from "@/components/json-ld"
import { Playground } from "@/components/playground/playground"
import { pageMetadata } from "@/lib/site"
import { docJsonLd } from "@/lib/structured-data"

export const dynamic = "force-static"

const TITLE = "Playground"
const DESCRIPTION =
  "Edit a BunnyTS app and send it requests in your browser. The real @bunnyts/core runs in a sandboxed worker; nothing is sent to a server."

export const metadata = pageMetadata({
  title: TITLE,
  description: DESCRIPTION,
  path: "/playground",
})

export default function PlaygroundPage() {
  return (
    <>
      <JsonLd data={docJsonLd({ title: TITLE, description: DESCRIPTION, path: "/playground" })} />
      <h1 className="sr-only">{TITLE}</h1>
      <Playground />
    </>
  )
}
