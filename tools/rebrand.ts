/**
 * Upstream-sync codemod: rewrites a Hyper source tree into BunnyTS naming.
 *
 * BunnyTS is a fork of Hyper (https://github.com/pontusab/hyper). This script is
 * the single, deterministic description of how upstream names map to ours, so an
 * upstream change can be brought over mechanically instead of renamed by hand.
 *
 * Run it inside a separate clone of upstream, then diff the result (`docs/upstream.md`):
 *
 *   git clone https://github.com/pontusab/hyper ../hyper-upstream
 *   cd ../hyper-upstream
 *   bun run ../bunnyts/tools/rebrand.ts --dry-run   # report what would change
 *   bun run ../bunnyts/tools/rebrand.ts             # rewrite tracked files in place
 *
 * Do not run it on this repository: the few places that name Hyper on purpose
 * (attribution, the migration guide, the footer credit) would be rewritten.
 *
 * It is rule-based, not a blind replace. Contents are left alone for license
 * texts, the changelog (history), archived design docs, lockfiles, and binaries.
 * Third-party names that merely contain "hyper" (HyperDX, "hyperspace") are kept.
 * A standalone `Hyper` becomes `Bunny` where it is the class and `BunnyTS`
 * where it is the product name.
 */

import { mkdir, rename } from "node:fs/promises"
import { dirname } from "node:path"

const DRY_RUN = process.argv.includes("--dry-run")

const BINARY_EXTENSIONS = /\.(png|jpe?g|gif|webp|ico|mp4|webm|ttf|otf|woff2?|r16f|wasm|zip|gz)$/i

/** Paths whose contents are never rewritten (attribution, history, generated, itself). */
const CONTENT_EXCLUDED: readonly RegExp[] = [
  /(^|\/)LICENSE$/,
  /^NOTICE$/,
  /^CHANGELOG\.md$/,
  /^bun\.lock$/,
  /^docs\/archive\//,
  /^apps\/website\/content\/docs\/migrating-from-hyper\.mdx$/,
  /^\.idea\//,
  /^tools\/rebrand\.ts$/,
]

/** Paths that keep an upstream name on purpose and are never moved. */
const PATH_EXCLUDED: readonly RegExp[] = [
  /migrating-from-hyper/,
  /^tools\/rebrand\.ts$/,
  /^\.idea\//,
]

/** Third-party / non-brand tokens that contain "hyper". */
const PROTECTED = ["HyperDX", "Hyperspace", "hyperspace"] as const

/** Keywords that always make the following `Hyper` the class. */
const STRONG_KEYWORDS_BEFORE = new Set([
  "extends",
  "instanceof",
  "typeof",
  "class",
  "interface",
  "keyof",
  "implements",
  "satisfies",
])

/** Keywords that are also English words: only trusted outside comments and strings. */
const WEAK_KEYWORDS_BEFORE = new Set([
  "new",
  "as",
  "type",
  "is",
  "import",
  "const",
  "let",
  "var",
  "export",
  "return",
])

/** Words that make a standalone `Hyper` an identifier when they follow it. */
const KEYWORDS_AFTER = new Set([
  "extends",
  "implements",
  "as",
  "from",
  "is",
  "instanceof",
  "satisfies",
])

const IDENT_PREFIX_CHARS = new Set(["{", ",", "(", "<", ">", "|", "&", ":", "=", "[", "!", "`"])
const IDENT_SUFFIX_CHARS = new Set([
  "(",
  "<",
  ">",
  ",",
  "}",
  ")",
  ";",
  "|",
  "&",
  "[",
  "]",
  "=",
  "{",
  "`",
  ":",
  "?",
])

function isCommentPosition(line: string, index: number): boolean {
  const trimmed = line.trimStart()
  if (trimmed.startsWith("*") || trimmed.startsWith("/*") || trimmed.startsWith("//")) return true
  const before = line.slice(0, index)
  const slashes = before.lastIndexOf("//")
  return slashes !== -1 && before[slashes - 1] !== ":"
}

function countBefore(line: string, index: number, quote: string): number {
  let count = 0
  for (let i = 0; i < index; i++) if (line[i] === quote && line[i - 1] !== "\\") count++
  return count
}

function insideBackticks(line: string, index: number): boolean {
  return countBefore(line, index, "`") % 2 === 1
}

function insideDoubleQuotes(line: string, index: number): boolean {
  return countBefore(line, index, '"') % 2 === 1
}

/** Decide whether a standalone `Hyper` in code is the class (→ Bunny) or the brand (→ BunnyTS). */
function isIdentifierUse(line: string, index: number): boolean {
  const before = line.slice(0, index)
  const after = line.slice(index + "Hyper".length)

  // Unambiguous syntax: a call, a generic, or a member access such as `Hyper.use`.
  if (after.startsWith("(") || after.startsWith("<") || after.startsWith("[")) return true
  if (/^\.[a-z][A-Za-z]*[(:`]/.test(after)) return true
  if (before.endsWith(".")) return true

  const wordBefore = /([A-Za-z]+)\s+$/.exec(before)?.[1]
  if (wordBefore !== undefined && STRONG_KEYWORDS_BEFORE.has(wordBefore)) return true

  if (insideDoubleQuotes(line, index)) return false
  if (isCommentPosition(line, index)) return insideBackticks(line, index)

  const wordAfter = /^\s+([A-Za-z]+)/.exec(after)?.[1]
  const charBefore = before.trimEnd().at(-1)
  const charAfter = after.trimStart()[0]
  const suffixOk =
    wordAfter !== undefined
      ? KEYWORDS_AFTER.has(wordAfter)
      : charAfter === undefined || IDENT_SUFFIX_CHARS.has(charAfter)
  if (!suffixOk) return false
  if (wordBefore !== undefined) return WEAK_KEYWORDS_BEFORE.has(wordBefore)
  return before.trim() === "" || (charBefore !== undefined && IDENT_PREFIX_CHARS.has(charBefore))
}

function rewriteStandalone(line: string, mode: "code" | "prose"): string {
  return line.replace(/(?<![A-Za-z0-9_])Hyper(?![A-Za-z0-9_])/g, (_match, index: number) => {
    if (mode === "prose") return insideBackticks(line, index) ? "Bunny" : "BunnyTS"
    return isIdentifierUse(line, index) ? "Bunny" : "BunnyTS"
  })
}

function rewriteLine(line: string, mode: "code" | "prose"): string {
  let out = line

  // 1. Infrastructure and published names.
  out = out.replaceAll("github.com/pontusab/hyper", "github.com/Bonafe-org/bunnyts")
  out = out.replaceAll("pontusab/hyper", "Bonafe-org/bunnyts")
  out = out.replaceAll("hyperjs.ai", "bunnyts.bonafe.org")
  out = out.replaceAll("usehyper", "bunnyts")
  out = out.replace(/\bcreate([- ])hyper\b/g, "create$1bunnyts")
  out = out.replace(/@hyper(?![A-Za-z0-9_-])/g, "@bunnyts")
  out = out.replace(/\?ref=hyper\b/g, "?ref=bunnyts")

  // 2. Constants and compound identifiers.
  out = out.replace(/HYPER(?![a-z])/g, "BUNNY")
  out = out.replace(/Hyper(?=[A-Z])/g, "Bunny")
  out = out.replace(/(?<=[a-z0-9])Hyper/g, "Bunny")

  // 3. Standalone `Hyper`: the class or the brand, depending on context.
  out = rewriteStandalone(out, mode)

  // 4. Everything lowercase: CLI command, paths, config files, table names.
  out = out.replaceAll("hyper", "bunny")
  return out
}

function isProseFile(path: string): boolean {
  return /\.(md|mdx|txt)$/i.test(path)
}

export function rewriteContent(path: string, content: string): string {
  const masked = PROTECTED.reduce(
    (text, token, i) => text.replaceAll(token, `\u0000P${i}\u0000`),
    content,
  )
  const prose = isProseFile(path)
  let inFence = false
  const lines = masked.split("\n").map((line) => {
    if (prose && /^\s*(```|~~~)/.test(line)) {
      inFence = !inFence
      return rewriteLine(line, "code")
    }
    return rewriteLine(line, prose && !inFence ? "prose" : "code")
  })
  return PROTECTED.reduce(
    (text, token, i) => text.replaceAll(`\u0000P${i}\u0000`, token),
    lines.join("\n"),
  )
}

export function rewritePath(path: string): string {
  return path
    .replaceAll("create-hyper", "create-bunnyts")
    .replaceAll("hyper", "bunny")
    .replaceAll("Hyper", "Bunny")
}

async function trackedFiles(): Promise<string[]> {
  const proc = Bun.spawn(["git", "ls-files", "-z"], { stdout: "pipe" })
  const out = await new Response(proc.stdout).text()
  return out.split("\0").filter(Boolean)
}

async function main(): Promise<void> {
  const files = await trackedFiles()
  let rewritten = 0
  let moved = 0

  for (const file of files) {
    const handle = Bun.file(file)
    if (!(await handle.exists())) continue

    if (!BINARY_EXTENSIONS.test(file) && !CONTENT_EXCLUDED.some((re) => re.test(file))) {
      const before = await handle.text()
      const after = rewriteContent(file, before)
      if (after !== before) {
        rewritten++
        if (!DRY_RUN) await Bun.write(file, after)
      }
    }

    const target = PATH_EXCLUDED.some((re) => re.test(file)) ? file : rewritePath(file)
    if (target !== file) {
      moved++
      if (DRY_RUN) {
        console.log(`move ${file} -> ${target}`)
      } else {
        await mkdir(dirname(target), { recursive: true })
        await rename(file, target)
      }
    }
  }

  console.log(`${DRY_RUN ? "would rewrite" : "rewrote"} ${rewritten} files, moved ${moved}`)
}

if (import.meta.main) await main()
