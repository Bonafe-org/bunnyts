/** `/learn.md` and `/learn/<track>/<lesson>.md`: the curriculum and each lesson as Markdown. */
import { FLAT_LESSONS, findLesson } from "@/lib/learn/curriculum"
import { buildLearnIndexMarkdown, readLessonMarkdown } from "@/lib/learn/markdown"
import { absoluteUrl } from "@/lib/site"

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
  if (markdown === null) {
    return new Response("Not Found\n", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8" },
    })
  }
  return new Response(markdown, {
    status: 200,
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      // The HTML page is the version search engines should index.
      link: `<${absoluteUrl(lesson?.href ?? "/learn")}>; rel="canonical"`,
      "cache-control": "public, max-age=300, stale-while-revalidate=3600",
    },
  })
}
