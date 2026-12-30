/**
 * Checks the translated docs and lessons against their English sources.
 *
 *   bun tools/check-translations.ts [locale] [--stamp] [--strict]
 *
 * Reports what a translation changed besides prose, pages not translated yet, and translations
 * made from an older English text. `--stamp` records the current English text as the one each
 * structurally sound translation was made from: run it only after bringing the prose up to date.
 * `--strict` also checks the pages that are behind, to see what updating them takes.
 */
import { existsSync } from "node:fs"
import { readFile, writeFile } from "node:fs/promises"
import { join, relative } from "node:path"
import { Glob } from "bun"
import {
  isBehind,
  sourceHash,
  translationProblems,
} from "../apps/website/lib/i18n/translation-check"
import { PREFIXED_LOCALES } from "../apps/website/lib/locales"

const CONTENT = join(import.meta.dir, "..", "apps", "website", "content")
const SECTIONS = ["docs", "learn"] as const

const args = process.argv.slice(2)
const stamp = args.includes("--stamp")
const strict = args.includes("--strict")
const only = args.find((arg) => !arg.startsWith("--"))
const locales = PREFIXED_LOCALES.map((locale) => locale.code).filter(
  (code) => !only || code === only,
)
if (locales.length === 0) {
  console.error(`Unknown locale "${only}".`)
  process.exit(2)
}

function withSourceHash(translated: string, hash: string): string {
  const text = translated.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n")
  if (/^sourceHash:.*$/m.test(text.split("\n---")[0] ?? "")) {
    return text.replace(/^sourceHash:.*$/m, `sourceHash: ${hash}`)
  }
  if (text.startsWith("---\n")) return text.replace(/^---\n/, `---\nsourceHash: ${hash}\n`)
  // Lessons have no frontmatter in English; the translation gets one for the stamp alone.
  return `---\nsourceHash: ${hash}\n---\n\n${text}`
}

let failures = 0
const behind: string[] = []
for (const locale of locales) {
  let missing = 0
  let stale = 0
  let sound = 0
  for (const section of SECTIONS) {
    const englishDir = join(CONTENT, section)
    for (const file of [...new Glob("**/*.mdx").scanSync(englishDir)].sort()) {
      const translatedPath = join(CONTENT, "i18n", locale, section, file)
      if (!existsSync(translatedPath)) {
        missing += 1
        continue
      }
      const english = await readFile(join(englishDir, file), "utf8")
      const translated = await readFile(translatedPath, "utf8")
      // A page whose English text moved on is behind, not broken, unless it is being stamped.
      if (!stamp && !strict && isBehind(english, translated)) {
        stale += 1
        behind.push(relative(CONTENT, translatedPath).replaceAll("\\", "/"))
        continue
      }
      const problems = translationProblems(english, translated)
      if (problems.length > 0) {
        failures += 1
        console.log(`\n${relative(CONTENT, translatedPath).replaceAll("\\", "/")}`)
        for (const problem of problems) console.log(`  - ${problem}`)
        continue
      }
      sound += 1
      const hash = sourceHash(english)
      if (stamp) {
        const stamped = withSourceHash(translated, hash)
        if (stamped !== translated) await writeFile(translatedPath, stamped)
      } else if (!new RegExp(`^sourceHash: ${hash}$`, "m").test(translated)) {
        stale += 1
      }
    }
  }
  console.log(
    `${locale}: ${sound} sound, ${missing} not translated${stamp ? "" : `, ${stale} behind the English text or not stamped`}`,
  )
}
if (behind.length > 0) {
  console.log(`\nBehind the English text (shown with a note until updated and stamped):`)
  for (const file of behind) console.log(`  ${file}`)
}
if (failures > 0) {
  console.log(`\n${failures} translated page(s) changed more than prose.`)
  process.exit(1)
}
