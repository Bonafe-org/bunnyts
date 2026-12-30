/** Client-side search over the records from `/search-index.json`. */
import MiniSearch from "minisearch"
import type { SearchKind, SearchRecord } from "./content/search-records"

export interface SearchHit {
  readonly record: SearchRecord
  /** A stretch of the record's text around the first matched term. */
  readonly snippet: string
}

export interface SearchFilter {
  readonly kinds?: readonly SearchKind[]
  /** Match whole pages only, not the sections inside them. */
  readonly pagesOnly?: boolean
}

export interface SearchIndex {
  search(query: string, filter?: SearchFilter): readonly SearchHit[]
}

const MAX_HITS = 12
const SNIPPET_CHARS = 110

function snippetFor(text: string, terms: readonly string[]): string {
  const lower = text.toLowerCase()
  const at = terms.map((term) => lower.indexOf(term)).find((index) => index >= 0) ?? 0
  const start = Math.max(0, at - 30)
  const slice = text.slice(start, start + SNIPPET_CHARS).trim()
  return `${start > 0 ? "…" : ""}${slice}${start + SNIPPET_CHARS < text.length ? "…" : ""}`
}

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u

/**
 * Words for Latin, Cyrillic and Devanagari text; one token per character for Chinese, which
 * has no spaces between words. A Chinese query then matches text holding all its characters.
 */
export function tokenize(text: string): string[] {
  return text.split(/[\s\p{Z}\p{P}\p{S}]+/u).flatMap((word) => {
    if (!CJK.test(word)) return word ? [word] : []
    return (
      word.match(
        /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+/gu,
      ) ?? []
    )
  })
}

export function createSearchIndex(records: readonly SearchRecord[]): SearchIndex {
  const byId = new Map(records.map((record) => [record.id, record]))
  const index = new MiniSearch<SearchRecord>({
    fields: ["title", "heading", "keywords", "text"],
    tokenize,
    searchOptions: {
      boost: { title: 6, keywords: 6, heading: 3 },
      prefix: true,
      fuzzy: (term) => (term.length > 4 ? 0.2 : false),
      combineWith: "AND",
      // A page outranks its own sections when both match the query equally well.
      boostDocument: (id) => (byId.get(id as string)?.heading ? 1 : 1.6),
    },
  })
  index.addAll([...records])

  return {
    search(query, { kinds, pagesOnly } = {}) {
      if (!query.trim()) return []
      const hits: SearchHit[] = []
      for (const result of index.search(query)) {
        const record = byId.get(result.id as string)
        if (!record || (kinds && !kinds.includes(record.kind))) continue
        if (pagesOnly && record.heading) continue
        hits.push({ record, snippet: snippetFor(record.text, result.queryTerms) })
        if (hits.length === MAX_HITS) break
      }
      return hits
    },
  }
}
