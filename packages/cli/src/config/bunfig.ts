/** The `[lint]` section `bunny init` writes, which loads the `lint` component into `bun lint`. */

import { stat, writeFile } from "node:fs/promises"
import { resolve } from "node:path"

export const BUNFIG_FILENAME = "bunfig.toml"

/**
 * The rules of the `lint` component to turn on in every app, by name as `bun lint` requires.
 * `import-boundaries` is left out: it does nothing until a project describes its folders.
 */
export const LINT_RULES = [
  "client-ip",
  "no-error-leak",
  "no-secret-fallback",
  "preserve-set-cookie",
  "timing-safe-secret",
] as const

export function lintBunfig(baseDir: string): string {
  const dir = baseDir.replaceAll("\\", "/").replace(/^\.\//, "").replace(/\/+$/, "")
  return `[lint]
plugins = ["./${dir}/lint/index.ts"]
# Components are updated with \`bunny update\`, so they are not linted or formatted here.
ignorePatterns = ["${dir}"]

[lint.rules]
${LINT_RULES.map((rule) => `"bunny/${rule}" = "error"`).join("\n")}

[fmt]
semi = false
printWidth = 100
ignorePatterns = ["${dir}", "bunny.lock.json"]
`
}

/** Writes `bunfig.toml` unless there is one. Returns its path when it wrote it. */
export async function writeLintBunfig(baseDir: string, cwd: string): Promise<string | null> {
  const path = resolve(cwd, BUNFIG_FILENAME)
  const exists = await stat(path).then(
    () => true,
    () => false,
  )
  if (exists) return null
  await writeFile(path, lintBunfig(baseDir))
  return path
}
