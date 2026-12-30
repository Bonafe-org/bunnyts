/** Compares a translated MDX page with its English source: only the prose may differ. */
import { createHash } from "node:crypto"

export interface PageShape {
  /** Frontmatter as written, key to raw value. */
  readonly frontmatter: Readonly<Record<string, string>>
  /** Every fenced block, fence lines included. */
  readonly codeBlocks: readonly string[]
  /** Heading levels in order, outside code. */
  readonly headings: readonly number[]
  /** Inline code spans, sorted: word order moves between languages, the spans do not change. */
  readonly inlineCode: readonly string[]
  /** Link and image targets, sorted. */
  readonly links: readonly string[]
  /** Components in order, with the attributes that are not prose. */
  readonly components: readonly string[]
}

/** Attributes whose value is text for the reader, so a translation changes them. */
const PROSE_ATTRIBUTES = new Set(["title", "note", "label", "alt"])

const normalize = (source: string): string => source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n")

/** The value stored in a translation's `sourceHash`: which English text it was made from. */
export function sourceHash(source: string): string {
  return createHash("sha256").update(normalize(source)).digest("hex").slice(0, 12)
}

export function pageShape(source: string): PageShape {
  const lines = normalize(source).split("\n")
  const frontmatter: Record<string, string> = {}
  const codeBlocks: string[] = []
  const headings: number[] = []
  const inlineCode: string[] = []
  const links: string[] = []
  const components: string[] = []

  let index = 0
  if (lines[0]?.trim() === "---") {
    index = 1
    while (index < lines.length && lines[index]?.trim() !== "---") {
      const match = /^([A-Za-z]+):\s*(.*)$/.exec(lines[index] ?? "")
      if (match?.[1]) frontmatter[match[1]] = (match[2] ?? "").trim()
      index += 1
    }
    index += 1
  }

  const prose: string[] = []
  let fence: string[] | undefined
  let fenceMark = ""
  for (; index < lines.length; index += 1) {
    const line = lines[index] ?? ""
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1]
    if (fence) {
      fence.push(line)
      if (mark && mark.startsWith(fenceMark) && line.trim() === mark) {
        codeBlocks.push(fence.join("\n"))
        fence = undefined
      }
      continue
    }
    if (mark) {
      fence = [line]
      prose.push("")
      fenceMark = mark
      continue
    }
    const heading = /^(#{1,6})\s+\S/.exec(line)
    if (heading?.[1]) headings.push(heading[1].length)
    prose.push(line)
    const withoutCode = line.replace(/`[^`\n]+`/g, "")
    for (const link of withoutCode.matchAll(/\]\(([^)\s]+)[^)]*\)/g)) links.push(link[1] ?? "")
    for (const tag of withoutCode.matchAll(
      /<([A-Z][A-Za-z]*)((?:\s+[a-zA-Z-]+(?:="[^"]*")?)*)\s*\/?>/g,
    )) {
      const attributes = [...(tag[2] ?? "").matchAll(/([a-zA-Z-]+)(?:="([^"]*)")?/g)]
        .filter((attribute) => !PROSE_ATTRIBUTES.has(attribute[1] ?? ""))
        .map((attribute) => `${attribute[1]}=${attribute[2] ?? ""}`)
        .sort()
      components.push([tag[1], ...attributes].join(" "))
    }
  }
  if (fence) codeBlocks.push(fence.join("\n"))
  // A formatter may wrap a paragraph inside a span, so spans are read per paragraph.
  for (const paragraph of prose.join("\n").split(/\n\s*\n/)) {
    for (const span of paragraph.matchAll(/`([^`]+)`/g)) {
      inlineCode.push((span[1] ?? "").replace(/\s+/g, " "))
    }
  }

  return {
    frontmatter,
    codeBlocks,
    headings,
    inlineCode: inlineCode.sort(),
    links: links.sort(),
    components,
  }
}

function firstDifference(a: readonly unknown[], b: readonly unknown[]): string {
  const length = Math.max(a.length, b.length)
  for (let i = 0; i < length; i += 1) {
    if (a[i] !== b[i]) {
      const show = (value: unknown) =>
        value === undefined ? "nothing" : JSON.stringify(String(value).slice(0, 120))
      return `item ${i + 1}: English has ${show(a[i])}, the translation has ${show(b[i])}`
    }
  }
  return ""
}

/** The `sourceHash` a translation carries, if it was ever stamped. */
export function translationStamp(translated: string): string | undefined {
  return /^sourceHash:\s*(\S+)\s*$/m.exec(normalize(translated).split("\n---")[0] ?? "")?.[1]
}

/**
 * True when the English page changed after the translation was stamped. Such a page is
 * served with a note saying so, and is not held to the English page's new structure until
 * someone brings it up to date: editing an English page must not break five translations.
 */
export function isBehind(english: string, translated: string): boolean {
  const stamp = translationStamp(translated)
  return stamp !== undefined && stamp !== sourceHash(english)
}

/** What a translation changed that it must not; empty when only the prose differs. */
export function translationProblems(english: string, translated: string): string[] {
  const source = pageShape(english)
  const target = pageShape(translated)
  const problems: string[] = []

  for (const key of ["title", "seoTitle", "description"]) {
    if (source.frontmatter[key] && !target.frontmatter[key]) {
      problems.push(`frontmatter: \`${key}\` is missing`)
    }
  }
  if ((source.frontmatter.related ?? "") !== (target.frontmatter.related ?? "")) {
    problems.push("frontmatter: `related` must stay as in English")
  }
  for (const key of Object.keys(target.frontmatter)) {
    if (key !== "sourceHash" && !(key in source.frontmatter)) {
      problems.push(`frontmatter: \`${key}\` is not in the English page`)
    }
  }

  const compare = (label: string, a: readonly unknown[], b: readonly unknown[]) => {
    const difference = firstDifference(a, b)
    if (difference) problems.push(`${label}: ${difference}`)
  }
  compare(
    "code blocks (must be identical, comments included)",
    source.codeBlocks,
    target.codeBlocks,
  )
  compare("headings (same levels in the same order)", source.headings, target.headings)
  compare("inline code (same spans, untranslated)", source.inlineCode, target.inlineCode)
  compare("links (same targets)", source.links, target.links)
  compare("components (same tags and ids)", source.components, target.components)
  return problems
}
