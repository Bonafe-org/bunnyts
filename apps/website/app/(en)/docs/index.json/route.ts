/** `GET /docs/index.json`: every page and lesson with its headings, for tools and agents. */
import { FRESH, jsonResponse } from "@/lib/cache"
import { buildDocsManifest } from "@/lib/content/manifest"

export const dynamic = "force-static"

export async function GET(): Promise<Response> {
  return jsonResponse(await buildDocsManifest(), FRESH)
}
