import type { Metadata } from "next"
import { DocPageView, docMetadata, docStaticParams } from "@/app/_views/doc-page"

interface PageProps {
  readonly params: Promise<{ readonly slug?: string[] }>
}

export const dynamic = "force-static"
export const dynamicParams = false

export function generateStaticParams() {
  return docStaticParams()
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  return docMetadata((await params).slug, "en")
}

export default async function DocPage({ params }: PageProps) {
  return <DocPageView slug={(await params).slug} locale="en" />
}
