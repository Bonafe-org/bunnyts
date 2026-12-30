import type { Metadata } from "next"
import { LessonPageView, lessonMetadata, lessonStaticParams } from "@/app/_views/learn-pages"

interface PageProps {
  readonly params: Promise<{ readonly track: string; readonly lesson: string }>
}

export const dynamic = "force-static"
export const dynamicParams = false

export function generateStaticParams() {
  return lessonStaticParams()
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { track, lesson } = await params
  return lessonMetadata(track, lesson, "en")
}

export default async function LessonPage({ params }: PageProps) {
  const { track, lesson } = await params
  return <LessonPageView track={track} lesson={lesson} locale="en" />
}
