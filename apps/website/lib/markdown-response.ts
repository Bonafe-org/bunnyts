/** The response of a page served as Markdown, or a plain 404 when there is no such page. */
import { absoluteUrl } from "./site"

/** `canonical` is the path of the HTML page, the version search engines should index. */
export function markdownResponse(markdown: string | null, canonical: string | null): Response {
  if (markdown === null || canonical === null) {
    return new Response("Not Found\n", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8" },
    })
  }
  return new Response(markdown, {
    status: 200,
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      link: `<${absoluteUrl(canonical)}>; rel="canonical"`,
      "cache-control": "public, max-age=300, stale-while-revalidate=3600",
    },
  })
}
