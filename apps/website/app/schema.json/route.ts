/**
 * `GET /schema.json` — alias for `/schema/bunny-config.json`.
 *
 * The CLI emits this URL into every `bunny.config.json` it scaffolds, so
 * editors that follow `$schema` get IntelliSense + validation out of the
 * box.
 */

import { jsonResponse, SCHEMA_TTL } from "@/lib/cache"
import { BUNNY_CONFIG_SCHEMA } from "../../../../tools/registry/schema"

export const dynamic = "force-static"

export function GET(): Response {
  return jsonResponse(BUNNY_CONFIG_SCHEMA, SCHEMA_TTL)
}
