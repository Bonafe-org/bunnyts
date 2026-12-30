/** The search records of a translated site, fetched by the palette on first open. */
import { FRESH } from "@/lib/cache"
import { getContentEntries } from "@/lib/content"
import { toSearchRecords } from "@/lib/content/search-records"
import { routeLocale, withLocales } from "@/lib/i18n/params"

export const dynamic = "force-static"
export const dynamicParams = false

export function generateStaticParams() {
  return withLocales([{}])
}

/** Lifecycle stages are left out: the Architecture Explorer they open is in English. */
export async function GET(
  _req: Request,
  context: { readonly params: Promise<{ readonly locale: string }> },
): Promise<Response> {
  const locale = routeLocale((await context.params).locale)
  return Response.json(toSearchRecords(await getContentEntries(locale)), {
    headers: { "cache-control": FRESH },
  })
}
