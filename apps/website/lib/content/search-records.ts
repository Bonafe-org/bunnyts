/** Flattens the content registry into the records the client-side search index is built from. */
import { LIFECYCLE_STAGES } from "../architecture-meta"
import type { ContentEntry, ContentKind } from "./index"

/** What a record points at: a page of content, an Explorer stage, or a lesson. */
export type SearchKind = ContentKind | "stage" | "lesson"

export interface SearchRecord {
  readonly id: string
  readonly kind: SearchKind
  /** Page title. */
  readonly title: string
  /** Section heading; absent on the record for the page itself. */
  readonly heading?: string
  readonly href: string
  readonly category: string
  /** Extra exact-match terms: the import name and bare package name. */
  readonly keywords: string
  readonly text: string
}

/** Long sections are cut: the index is downloaded by the browser on first search. */
const MAX_TEXT_CHARS = 900

function clip(text: string): string {
  return text.length > MAX_TEXT_CHARS ? `${text.slice(0, MAX_TEXT_CHARS)}…` : text
}

export function toSearchRecords(entries: readonly ContentEntry[]): readonly SearchRecord[] {
  return entries.flatMap((entry) => {
    const keywords = entry.packageId
      ? `${entry.packageId} ${entry.slug.replace(/^packages\//, "")}`
      : ""
    const base = { kind: entry.kind, title: entry.title, category: entry.category, keywords }
    return [
      {
        ...base,
        id: entry.href,
        href: entry.href,
        text: clip(`${entry.description} ${entry.intro}`.trim()),
      },
      ...entry.sections.map((section) => ({
        ...base,
        id: `${entry.href}#${section.id}`,
        heading: section.heading,
        href: `${entry.href}#${section.id}`,
        text: clip(section.text),
      })),
    ]
  })
}

/** Where the Architecture Explorer shows a lifecycle stage. */
export function lifecycleStageHref(id: string): string {
  return `/explorer?view=lifecycle&node=${id}`
}

/** One record per request-lifecycle stage, so the function that implements it is findable. */
export function lifecycleSearchRecords(): readonly SearchRecord[] {
  return LIFECYCLE_STAGES.map((stage) => ({
    id: lifecycleStageHref(stage.id),
    kind: "stage" as const,
    title: stage.title,
    href: lifecycleStageHref(stage.id),
    category: "Request lifecycle",
    keywords: stage.symbol,
    text: stage.summary.replaceAll("`", ""),
  }))
}
