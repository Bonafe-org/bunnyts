/** The search records behind the command palette, fetched on first open. */
import { FRESH } from "@/lib/cache"
import { getContentEntries } from "@/lib/content"
import { toSearchRecords } from "@/lib/content/search-records"

export const dynamic = "force-static"

export async function GET(): Promise<Response> {
  const records = toSearchRecords(await getContentEntries())
  return Response.json(records, {
    headers: { "cache-control": FRESH },
  })
}
