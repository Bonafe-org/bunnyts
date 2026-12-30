/** The search records behind the command palette, fetched on first open. */
import { FRESH } from "@/lib/cache"
import { getContentEntries } from "@/lib/content"
import { lifecycleSearchRecords, toSearchRecords } from "@/lib/content/search-records"
import { lessonSearchRecords } from "@/lib/learn"

export const dynamic = "force-static"

export async function GET(): Promise<Response> {
  const records = [
    ...toSearchRecords(await getContentEntries()),
    ...lifecycleSearchRecords(),
    ...(await lessonSearchRecords()),
  ]
  return Response.json(records, {
    headers: { "cache-control": FRESH },
  })
}
