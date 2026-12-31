/**
 * Chooses what to show a model about a codebase for one question, inside a token budget.
 *
 * It ranks files by how well their declarations and their paths match the words of the
 * question, by how close they sit in the import graph to the best matches, and by
 * whether they changed recently. It returns outlines with `path:line` references, not
 * file contents: Warren's index holds none. Given a way to search file contents, it also looks there for the
 * words that matched no name and no path. Nothing here calls a model; token counts are
 * estimates.
 */
import { metrics } from "@opentelemetry/api"
import { type FileOutline, type IndexReader, NotAnswered } from "./index-reader.ts"

export interface ContextBudget {
  /** The most tokens the whole prompt may hold. */
  readonly maxInputTokens: number
  /** Tokens of that total kept for everything that is not this context. Default 0. */
  readonly reservedTokens?: number
}

/** Files whose contents hold a word, as whoever has the files can tell. */
export interface ContentMatches {
  /** `lines` is how many lines matched, counted up to a small maximum. */
  readonly files: readonly { readonly path: string; readonly lines: number }[]
  /** True when more files matched than the search was willing to list. */
  readonly tooMany: boolean
}

/**
 * Searches the contents of the repository's files for one word, ignoring case, at the
 * start of a word. Warren's index holds no contents, so whoever calls `selectContext`
 * provides this, with paths relative to the root that was indexed.
 */
export type ContentSearch = (word: string) => Promise<ContentMatches>

export interface ContextRequest {
  /** The question or task, in plain words. */
  readonly query: string
  /** Files already known to matter. */
  readonly seeds?: readonly string[]
  /** Files that changed recently, such as the paths of a `repository.diff` result. */
  readonly changed?: readonly string[]
  readonly budget: ContextBudget
  /**
   * Looks inside files, for words of the question that matched no declared name and no
   * path. Without it, such words find nothing. An error it throws ends the selection.
   */
  readonly content?: ContentSearch
  /** Most files to describe. Default 12, at most 50. */
  readonly maxFiles?: number
}

export interface ContextFile {
  readonly path: string
  readonly score: number
  /** Why the file was chosen, most important first. */
  readonly reasons: readonly string[]
  readonly bytes: number
  /** Estimated tokens of this file's part of the text. */
  readonly tokens: number
  /** True when only exported declarations were listed, to fit the budget. */
  readonly reduced: boolean
}

export interface ContextSelection {
  /** Ready to put in a prompt. Empty when nothing matched. */
  readonly text: string
  readonly files: readonly ContextFile[]
  /** Estimated tokens of `text`. */
  readonly tokensSelected: number
  /** Estimated tokens of reading the chosen files whole, minus `tokensSelected`. */
  readonly tokensAvoided: number
  /** Files that matched before the budget and the file limit were applied. */
  readonly candidates: number
  /** Chosen files left out because the budget was used up. */
  readonly overBudget: number
}

/** The estimate the adapter already uses: four characters to a token. */
export const estimateTokens = (text: string): number => Math.ceil(text.length / 4)

const MAX_TERMS = 10
const SEARCH_LIMIT = 25
const GRAPH_SOURCES = 8
const DEPENDENTS_LIMIT = 30
const SEED_SCORE = 10
/** A word found in more paths than this says too little about any one of them. */
const PATH_LIMIT = 40
/** Words searched for in contents: each search may read every file. */
const MAX_CONTENT_WORDS = 5
const STOP_WORDS = new Set(
  "about after again against also another because before being between both cannot could does doing done each every from have having here into itself just like make many more most much must need only other over same should some such than that their them then there these they this those through under used uses using very want what when where which while will with within without would your code file files function functions class method work works does how why".split(
    " ",
  ),
)

interface Term {
  readonly text: string
  /** Written like a name in code: inner capitals, underscores or digits. */
  readonly identifier: boolean
}

/** The words of the question worth searching for, names first, then longer words. */
export function queryTerms(query: string): Term[] {
  const seen = new Map<string, Term>()
  for (const [word] of query.matchAll(/[A-Za-z_$][A-Za-z0-9_$]*/g)) {
    const lower = word.toLowerCase()
    if (word.length < 4 || STOP_WORDS.has(lower) || seen.has(lower)) continue
    seen.set(lower, { text: word, identifier: /[a-z0-9][A-Z]|_|\d/.test(word) })
  }
  return [...seen.values()]
    .sort((a, b) => Number(b.identifier) - Number(a.identifier) || b.text.length - a.text.length)
    .slice(0, MAX_TERMS)
}

/**
 * The words of the question to look for in file paths: plain words and hyphenated
 * compounds such as `sub-app`, each also without a plural or verb ending, since a file
 * is rarely named `migrations.ts` or `scheduling.ts`.
 */
export function pathWords(query: string): string[] {
  const words = new Set<string>()
  for (const [found] of query.matchAll(/[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*/g)) {
    const word = found.toLowerCase()
    if (word.length < 4 || STOP_WORDS.has(word)) continue
    words.add(word)
    const stem = word.replace(/(?:ing|ed|er|es|s)$/, "")
    if (stem.length >= 4 && stem !== word) words.add(stem)
  }
  return [...words].sort((a, b) => b.length - a.length || (a < b ? -1 : 1)).slice(0, MAX_TERMS * 2)
}

/**
 * The words to look for in contents: those of which no form found a name or a path,
 * each in its shortest form, so that `masked` also finds `masks`.
 */
function contentWords(query: string, matched: ReadonlySet<string>): string[] {
  const forms = pathWords(query)
  const roots = forms.filter(
    (word) => !forms.some((other) => other !== word && word.startsWith(other)),
  )
  return roots.filter((root) => !forms.some((form) => form.startsWith(root) && matched.has(form)))
}

/** How much of a path a word accounts for: the file's own name counts most. */
function pathMatch(path: string, word: string): number {
  const segments = path.toLowerCase().split("/")
  const file = segments.pop()!
  const base = file.replace(/(?:\.(?:test|spec|integration|d))*\.[a-z0-9]+$/, "")
  if (base === word) return 5
  if (segments.includes(word)) return 3
  if (base.includes(word)) return 2
  return 1
}

/** Paths the question names outright, such as `src/tasks/store.ts`. */
function queryPaths(query: string): string[] {
  return [...query.matchAll(/[\w@.-]+(?:\/[\w@.-]+)+\.[A-Za-z]{1,5}/g)].map(([path]) => path)
}

interface Candidate {
  score: number
  readonly reasons: Map<string, number>
}

let selected: ReturnType<ReturnType<typeof metrics.getMeter>["createCounter"]> | undefined
let avoided: typeof selected

function record(tokensSelected: number, tokensAvoided: number): void {
  const meter = metrics.getMeter("bunny-warren-langgraph")
  selected ??= meter.createCounter("warren.context.tokens_selected", {
    description: "Estimated tokens of context handed to a model",
  })
  avoided ??= meter.createCounter("warren.context.tokens_avoided", {
    description: "Estimated tokens not spent because outlines replaced whole files",
  })
  selected.add(tokensSelected)
  avoided.add(tokensAvoided)
}

export async function selectContext(
  reader: IndexReader,
  request: ContextRequest,
): Promise<ContextSelection> {
  const candidates = new Map<string, Candidate>()
  const add = (path: string, points: number, reason: string): void => {
    const candidate = candidates.get(path) ?? { score: 0, reasons: new Map<string, number>() }
    candidate.score += points
    candidate.reasons.set(reason, Math.max(candidate.reasons.get(reason) ?? 0, points))
    candidates.set(path, candidate)
  }
  const outlines = new Map<string, FileOutline | null>()
  const outline = async (path: string): Promise<FileOutline | null> => {
    if (!outlines.has(path)) {
      outlines.set(
        path,
        await reader.outline(path).catch((err: unknown) => {
          if (err instanceof NotAnswered && err.reason !== "closed" && err.reason !== "no_access") {
            return null
          }
          throw err
        }),
      )
    }
    return outlines.get(path)!
  }

  for (const path of [...(request.seeds ?? []), ...queryPaths(request.query)]) {
    if ((await outline(path)) !== null) add(path, SEED_SCORE, "named in the request")
  }

  // Declarations whose name matches a word of the question. A word that matches many
  // names says little, so its weight falls with the number of hits.
  /** Words that found something by name or by path, in lower case. */
  const matched = new Set<string>()
  for (const term of queryTerms(request.query)) {
    const hits = await reader.symbols(term.text, { limit: SEARCH_LIMIT })
    if (hits.length > 0) matched.add(term.text.toLowerCase())
    const rarity = 1 / Math.log2(2 + hits.length)
    const best = new Map<string, { points: number; name: string }>()
    for (const hit of hits) {
      const name = hit.name.toLowerCase()
      const wanted = term.text.toLowerCase()
      const closeness = name === wanted ? 6 : name.startsWith(wanted) ? 3 : 1
      const points = closeness * (term.identifier ? 2 : 1) * (hit.exported ? 1.25 : 1) * rarity
      if (points > (best.get(hit.path)?.points ?? 0)) best.set(hit.path, { points, name: hit.name })
    }
    for (const [path, { points, name }] of best) add(path, points, `declares ${name}`)
  }

  // Files whose path holds a word of the question. A word in many paths says little,
  // and one in more paths than a page holds is skipped. A file is counted once per
  // word of the question, whichever form of the word matched best.
  const byPath = new Map<string, Map<string, number>>()
  for (const word of pathWords(request.query)) {
    const page = await reader.files(undefined, PATH_LIMIT, word)
    if (page.files.length > 0) matched.add(word)
    if (page.next !== null) continue
    const rarity = 1 / Math.log2(2 + page.files.length)
    for (const { path } of page.files) {
      const points = pathMatch(path, word) * rarity
      const words = byPath.get(path) ?? new Map<string, number>()
      const root = [...words.keys()].find(
        (other) => other.startsWith(word) || word.startsWith(other),
      )
      if (root === undefined) words.set(word, points)
      else if (points > words.get(root)!) words.set(root, points)
      byPath.set(path, words)
    }
  }
  for (const [path, words] of byPath) {
    for (const [word, points] of words) add(path, points, `path contains ${word}`)
  }

  // What is left: words in no declared name and no path. Only the contents can say
  // where they belong, and only the caller can read those.
  if (request.content !== undefined) {
    const unmatched = contentWords(request.query, matched).slice(0, MAX_CONTENT_WORDS)
    for (const word of unmatched) {
      const found = await request.content(word)
      if (found.tooMany) continue
      const rarity = 1 / Math.log2(2 + found.files.length)
      for (const { path, lines } of found.files) {
        add(path, (lines >= 3 ? 2 : lines === 2 ? 1.5 : 1) * rarity, `mentions ${word}`)
      }
    }
  }

  // Neighbours in the import graph of the strongest matches.
  const strongest = [...candidates.entries()]
    .sort(([a, x], [b, y]) => y.score - x.score || (a < b ? -1 : 1))
    .slice(0, GRAPH_SOURCES)
  for (const [path, { score }] of strongest) {
    const [dependencies, dependents] = await Promise.all([
      reader.dependencies(path).catch(() => []),
      reader
        .dependents(path, DEPENDENTS_LIMIT)
        .then((answer) => answer.edges)
        .catch(() => []),
    ])
    for (const target of new Set(dependencies.map((edge) => edge.toPath))) {
      if (target !== null && target !== path) add(target, score * 0.3, `imported by ${path}`)
    }
    for (const source of new Set(dependents.map((edge) => edge.path))) {
      if (source !== path) add(source, score * 0.2, `imports ${path}`)
    }
  }

  // A recent change makes a file that already matched more likely to be the one meant.
  for (const path of request.changed ?? []) {
    if (candidates.has(path)) add(path, 1.5, "changed recently")
  }

  const ranked = [...candidates.entries()].sort(
    ([a, x], [b, y]) => y.score - x.score || (a < b ? -1 : 1),
  )
  const budget = Math.max(
    0,
    Math.trunc(request.budget.maxInputTokens) - Math.trunc(request.budget.reservedTokens ?? 0),
  )
  const maxFiles = Math.min(50, Math.max(1, Math.trunc(request.maxFiles ?? 12)))

  const files: ContextFile[] = []
  const parts: string[] = []
  let tokensSelected = 0
  let wholeFiles = 0
  let overBudget = 0
  for (const [path, candidate] of ranked.slice(0, maxFiles)) {
    const found = await outline(path)
    if (found === null) continue
    const reasons = [...candidate.reasons.entries()]
      .sort(([, a], [, b]) => b - a)
      .slice(0, 3)
      .map(([reason]) => reason)
    const describe = (exportedOnly: boolean): string =>
      [
        `## ${path} (${found.file.bytes} bytes): ${reasons.join("; ")}`,
        ...found.symbols
          .filter((symbol) => !exportedOnly || symbol.exported)
          .map(
            (symbol) =>
              `${symbol.startLine}-${symbol.endLine} ${symbol.exported ? "export " : ""}${symbol.kind} ${symbol.name}`,
          ),
      ].join("\n")
    let part = describe(false)
    let reduced = false
    if (tokensSelected + estimateTokens(part) > budget) {
      part = describe(true)
      reduced = true
    }
    const tokens = estimateTokens(part) + 1
    if (tokensSelected + tokens > budget) {
      overBudget++
      continue
    }
    parts.push(part)
    tokensSelected += tokens
    wholeFiles += Math.ceil(found.file.bytes / 4)
    files.push({
      path,
      score: Math.round(candidate.score * 100) / 100,
      reasons,
      bytes: found.file.bytes,
      tokens,
      reduced,
    })
  }

  const tokensAvoided = Math.max(0, wholeFiles - tokensSelected)
  if (files.length > 0) record(tokensSelected, tokensAvoided)
  return {
    text: parts.join("\n\n"),
    files,
    tokensSelected,
    tokensAvoided,
    candidates: candidates.size,
    overBudget,
  }
}
