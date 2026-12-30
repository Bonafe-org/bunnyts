/** `/learn.md` and `/learn/<track>/<lesson>.md`: the curriculum and each lesson as Markdown. */
import { FLAT_LESSONS, findLesson } from "@/lib/learn/curriculum"
import { buildLearnIndexMarkdown, readLessonMarkdown } from "@/lib/learn/markdown"
import { markdownResponse } from "@/lib/markdown-response"

export const dynamic = "force-static"
export const dynamicParams = false

export function generateStaticParams() {
  return [{ slug: [] }, ...FLAT_LESSONS.map((lesson) => ({ slug: [lesson.track.id, lesson.id] }))]
}

export async function GET(
  _req: Request,
  context: { readonly params: Promise<{ readonly slug?: string[] }> },
): Promise<Response> {
  const { slug = [] } = await context.params
  const [trackId = "", lessonId = ""] = slug
  const lesson = slug.length === 2 ? findLesson(trackId, lessonId) : undefined
  const markdown =
    slug.length === 0
      ? buildLearnIndexMarkdown()
      : lesson
        ? await readLessonMarkdown(trackId, lessonId)
        : null
  return markdownResponse(markdown, lesson?.href ?? "/learn")
}
