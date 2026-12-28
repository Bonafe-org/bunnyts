/**
 * `GET /schema/<file>.json` — JSON Schemas published at stable URLs.
 *
 *   /schema/bunny-config.json   — config file written by `bunny init`
 *   /schema/registry-item.json  — single-component manifest
 *   /schema/registry.json       — registry index
 *   /schema/routes.json         — output of `bunny routes --json`
 */

import { jsonResponse, SCHEMA_TTL } from "@/lib/cache"
import {
  BUNNY_CONFIG_SCHEMA,
  REGISTRY_INDEX_SCHEMA,
  REGISTRY_ITEM_SCHEMA,
  ROUTE_GRAPH_SCHEMA,
} from "../../../../../tools/registry/schema"

const SCHEMAS: Readonly<Record<string, unknown>> = {
  "bunny-config.json": BUNNY_CONFIG_SCHEMA,
  "registry-item.json": REGISTRY_ITEM_SCHEMA,
  "registry.json": REGISTRY_INDEX_SCHEMA,
  "routes.json": ROUTE_GRAPH_SCHEMA,
}

interface RouteContext {
  readonly params: Promise<{ readonly file: string }>
}

export const dynamic = "force-static"
export const dynamicParams = false

export function generateStaticParams() {
  return Object.keys(SCHEMAS).map((file) => ({ file }))
}

export async function GET(_req: Request, { params }: RouteContext): Promise<Response> {
  const { file } = await params
  const schema = SCHEMAS[file]
  if (!schema) return jsonResponse({ error: `unknown schema: ${file}` }, SCHEMA_TTL, 404)
  return jsonResponse(schema, SCHEMA_TTL)
}
