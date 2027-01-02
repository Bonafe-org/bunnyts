/** Server-side syntax highlighting for docs code blocks: Shiki with GitHub's default themes. */
import { createHighlighter, type Highlighter } from "shiki"

const LANGS = [
  "ts",
  "tsx",
  "js",
  "json",
  "bash",
  "toml",
  "dockerfile",
  "yaml",
  "sql",
  "rust",
  "c",
] as const
type Lang = (typeof LANGS)[number]

const ALIASES: Readonly<Record<string, Lang>> = {
  typescript: "ts",
  javascript: "js",
  sh: "bash",
  shell: "bash",
  yml: "yaml",
}

/**
 * Code is shown in GitHub's default colors. Each token carries both themes' colors as
 * `--shiki-dark` and `--shiki-light`, and `app/platform.css` picks one, so a page is rendered
 * once for both site themes.
 */
export const CODE_THEMES = { dark: "github-dark-default", light: "github-light-default" } as const

let highlighter: Promise<Highlighter> | undefined

function getHighlighter(): Promise<Highlighter> {
  highlighter ??= createHighlighter({ themes: Object.values(CODE_THEMES), langs: [...LANGS] })
  return highlighter
}

function resolveLang(lang: string): Lang | "text" {
  const known = (LANGS as readonly string[]).includes(lang) ? (lang as Lang) : ALIASES[lang]
  return known ?? "text"
}

/** Parses fence meta like `{1,4-6}` into the set of 1-based lines to mark. */
export function parseHighlightLines(meta: string | undefined): ReadonlySet<number> {
  const lines = new Set<number>()
  const match = /\{([\d,\s-]+)\}/.exec(meta ?? "")
  if (!match?.[1]) return lines
  for (const part of match[1].split(",")) {
    const [from, to] = part.trim().split("-").map(Number)
    if (!from || Number.isNaN(from)) continue
    const end = to && !Number.isNaN(to) ? to : from
    for (let line = from; line <= end && line - from < 500; line += 1) lines.add(line)
  }
  return lines
}

/** Returns a `<pre><code>` block with one `<span class="line">` per line. */
export async function highlightCode(
  code: string,
  lang: string,
  marked: ReadonlySet<number> = new Set(),
): Promise<string> {
  const shiki = await getHighlighter()
  return shiki.codeToHtml(code, {
    lang: resolveLang(lang),
    themes: CODE_THEMES,
    // No inline `color`: the stylesheet chooses between the two variables.
    defaultColor: false,
    transformers: [
      {
        pre(node) {
          // The panel owns the surface; Shiki's inline background and color would fight the theme.
          delete node.properties.style
          delete node.properties.tabindex
        },
        line(node, line) {
          if (marked.has(line)) this.addClassToHast(node, "line-marked")
        },
      },
    ],
  })
}

export interface CodeToken {
  readonly text: string
  readonly dark: string
  readonly light: string
}

/** The lines of a piece of code as tokens with both themes' colors, for views that mark parts of it. */
export async function tokenizeCode(
  code: string,
  lang: string,
): Promise<readonly (readonly CodeToken[])[]> {
  const shiki = await getHighlighter()
  const lines = shiki.codeToTokensWithThemes(code, { lang: resolveLang(lang), themes: CODE_THEMES })
  return lines.map((line) =>
    line.map(({ content, variants }) => ({
      text: content,
      dark: variants.dark?.color ?? "inherit",
      light: variants.light?.color ?? "inherit",
    })),
  )
}
