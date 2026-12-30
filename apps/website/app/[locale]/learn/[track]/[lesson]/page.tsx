import type { Metadata } from "next"
import { LessonPageView, lessonMetadata, lessonStaticParams } from "@/app/_views/learn-pages"
import { routeLocale, withLocales } from "@/lib/i18n/params"

interface PageProps {
  readonly params: Promise<{
    readonly locale: string
    readonly track: string
    readonly lesson: string
  }>
}

export const dynamic = "force-static"
export const dynamicParams = false

export function generateStaticParams() {
  return withLocales(lessonStaticParams())
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale, track, lesson } = await params
  return lessonMetadata(track, lesson, routeLocale(locale))
}

export default async function LocalizedLessonPage({ params }: PageProps) {
  const { locale, track, lesson } = await params
  return <LessonPageView track={track} lesson={lesson} locale={routeLocale(locale)} />
}
