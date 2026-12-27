/**
 * Runs a codemod's rule with `bun lint` and applies what it reports.
 *
 * `bun lint` brings the parser, TypeScript and JSX included, and the scopes. `--fix` is never used:
 * it would also apply the linter's own rules, which rewrite code the codemod has no business with.
 * The files are linted as copies in a temporary folder, so the project's settings don't take part.
 */

import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, extname, join } from "node:path"

/** Replaces the text between two offsets. */
export type Edit = readonly [start: number, end: number, text: string]

export interface SourceResult {
  /** New contents of the files that change, by path. */
  readonly changed: ReadonlyMap<string, string>
  /** Files that could not be parsed, and were left alone. */
  readonly failed: readonly { readonly path: string; readonly message: string }[]
}

interface LintReport {
  readonly filePath: string
  readonly messages: readonly {
    readonly ruleId: string | null
    readonly fatal?: boolean
    readonly message: string
    readonly line?: number
  }[]
}

export function applyEdits(source: string, edits: readonly Edit[]): string {
  // `{ Hyper }` is one place in the text but two nodes, so a rule can report it twice.
  const unique = [...new Map(edits.map((edit) => [`${edit[0]}-${edit[1]}`, edit])).values()]
  let out = ""
  let at = 0
  for (const [start, end, text] of unique.sort((a, b) => a[0] - b[0])) {
    if (start < at) throw new Error("the codemod reported edits that overlap")
    out += source.slice(at, start) + text
    at = end
  }
  return out + source.slice(at)
}

/** Runs the rule `codemod/edits` of `plugin` over `files`, which maps project paths to contents. */
export async function transformSources(
  files: ReadonlyMap<string, string>,
  plugin: string,
  options: Readonly<Record<string, unknown>>,
): Promise<SourceResult> {
  const changed = new Map<string, string>()
  const failed: { path: string; message: string }[] = []
  if (files.size === 0) return { changed, failed }

  const work = await mkdtemp(join(tmpdir(), "bunny-codemod-"))
  try {
    // Flat names, so no path looks like one the linter skips.
    const paths: Record<string, string> = {}
    for (const path of files.keys()) {
      const extension = path.endsWith(".d.ts") ? ".d.ts" : extname(path)
      paths[`file-${Object.keys(paths).length}${extension}`] = path
    }
    const rule = Bun.TOML.stringify({
      lint: {
        plugins: [plugin.replaceAll("\\", "/")],
        rules: { "codemod/edits": ["error", { ...options, paths }] },
      },
    })
    await Promise.all([
      Bun.write(join(work, "bunfig.toml"), rule),
      Bun.write(join(work, "package.json"), `{"private":true}`),
      ...Object.entries(paths).map(([name, path]) =>
        Bun.write(join(work, name), files.get(path) ?? ""),
      ),
    ])
    const proc = Bun.spawn(
      [process.execPath, "lint", "--no-script", "--no-inline-config", "-f", "json", "."],
      { cwd: work, stdin: "ignore", stdout: "pipe", stderr: "pipe" },
    )
    const [stdout, stderr] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ])
    let reports: readonly LintReport[]
    try {
      reports = JSON.parse(stdout) as readonly LintReport[]
    } catch {
      throw new Error(`bun lint failed: ${stderr.trim() || stdout.trim()}`)
    }
    if (reports.length !== files.size) {
      throw new Error(`bun lint read ${reports.length} of ${files.size} files`)
    }

    for (const { filePath, messages } of reports) {
      const path = paths[basename(filePath.replaceAll("\\", "/"))]
      const source = path === undefined ? undefined : files.get(path)
      if (path === undefined || source === undefined) continue
      const fatal = messages.find((m) => m.fatal)
      if (fatal) failed.push({ path, message: `line ${fatal.line ?? "?"}: ${fatal.message}` })
      const report = messages.find((m) => m.ruleId === "codemod/edits")
      if (!report) continue
      const next = applyEdits(source, JSON.parse(report.message) as Edit[])
      if (next !== source) changed.set(path, next)
    }
    return { changed, failed }
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}
