/** Writes a template's files into a project. Shared by `bunny init` and `bunny add --template`. */

import { mkdir, readFile, writeFile } from "node:fs/promises"
import { basename, dirname, resolve } from "node:path"
import { rewriteFile } from "./registry/index.ts"
import type { Template } from "./templates.ts"

export interface ScaffoldOptions {
  readonly cwd: string
  readonly alias: string
  readonly baseDir: string
  readonly cliVersion: string
  readonly force: boolean
  readonly dryRun?: boolean
}

export interface ScaffoldResult {
  /** Files created or replaced, relative to `cwd`. */
  readonly written: readonly string[]
  /** Files that were already there with other contents, left alone. */
  readonly kept: readonly string[]
}

export async function writeTemplate(
  template: Template,
  opts: ScaffoldOptions,
): Promise<ScaffoldResult> {
  const written: string[] = []
  const kept: string[] = []
  for (const [rel, source] of Object.entries(template.files)) {
    const path = resolve(opts.cwd, rel)
    const next = render(rel, source, opts)
    const current = await readFile(path, "utf8").catch(() => null)
    if (current === next) continue
    if (current !== null && !opts.force) {
      kept.push(rel)
      continue
    }
    written.push(rel)
    if (opts.dryRun) continue
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, next)
  }
  return { written, kept }
}

/** Fills in the app's name, the CLI's version, and the project's alias and component folder. */
function render(rel: string, source: string, opts: ScaffoldOptions): string {
  const { alias, baseDir } = opts
  let out = source.replaceAll("__BUNNY_CLI_VERSION__", opts.cliVersion)
  if (rel === "package.json" || rel === "README.md" || rel === "src/app.ts") {
    out = out.replaceAll("my-bunny-app", sanitizePkgName(basename(opts.cwd)))
  }
  // The root tsconfig is patched by `patchTsConfig`; an app in a subfolder has its own.
  if (rel.endsWith("/tsconfig.json")) {
    out = out
      .replaceAll(`"@bunnyts/*"`, `"${alias}/*"`)
      .replaceAll("../src/bunny/*", `../${baseDir}/*`)
  }
  if (/\.tsx?$/.test(rel) && alias !== "@bunnyts") {
    out = rewriteFile(out, { alias, targetPath: rel, baseDir, subpathsByComponent: new Map() })
  }
  return out
}

export function sanitizePkgName(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return cleaned || "my-bunny-app"
}

interface PackageJson {
  workspaces?: string[]
  scripts?: Record<string, string>
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  [key: string]: unknown
}

/**
 * Adds a template's workspaces, scripts, and dependencies to an existing `package.json`.
 * What the project already defines stays. Returns the names of scripts that differ.
 */
export function mergePackageJson(
  current: string,
  template: string,
): { readonly merged: string; readonly keptScripts: readonly string[] } {
  const mine = JSON.parse(current) as PackageJson
  const theirs = JSON.parse(template) as PackageJson
  const keptScripts = Object.entries(theirs.scripts ?? {})
    .filter(([name, script]) => mine.scripts?.[name] !== undefined && mine.scripts[name] !== script)
    .map(([name]) => name)
  const workspaces = [...new Set([...(mine.workspaces ?? []), ...(theirs.workspaces ?? [])])]
  const merged: PackageJson = { ...mine, ...(workspaces.length > 0 && { workspaces }) }
  for (const field of ["scripts", "dependencies", "devDependencies"] as const) {
    if (theirs[field] || mine[field]) merged[field] = { ...theirs[field], ...mine[field] }
  }
  return { merged: `${JSON.stringify(merged, null, 2)}\n`, keptScripts }
}
