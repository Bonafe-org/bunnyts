/** `/<locale>/learn.md` and `/<locale>/learn/<track>/<lesson>.md`: the lessons as Markdown. */
import { routeLocale, withLocales } from "@/lib/i18n/params"
import { localizedPath } from "@/lib/i18n/paths"
import { FLAT_LESSONS, findLesson } from "@/lib/learn/curriculum"
import { buildLearnIndexMarkdown, readLessonMarkdown } from "@/lib/learn/markdown"
import { markdownResponse } from "@/lib/markdown-response"

export const dynamic = "force-static"
export const dynamicParams = false

export function generateStaticParams() {
  return withLocales([
    { slug: [] as string[] },
    ...FLAT_LESSONS.map((lesson) => ({ slug: [lesson.track.id, lesson.id] })),
  ])
}

export async function GET(
  _req: Request,
  context: { readonly params: Promise<{ readonly locale: string; readonly slug?: string[] }> },
): Promise<Response> {
  const { locale: segment, slug = [] } = await context.params
  const locale = routeLocale(segment)
  const [trackId = "", lessonId = ""] = slug
  const lesson = slug.length === 2 ? findLesson(trackId, lessonId) : undefined
  const markdown =
    slug.length === 0
      ? buildLearnIndexMarkdown(locale)
      : lesson
        ? await readLessonMarkdown(trackId, lessonId, locale)
        : null
  return markdownResponse(markdown, localizedPath(locale, lesson?.href ?? "/learn"))
}
