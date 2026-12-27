/** Moves a Hyper project to BunnyTS. The copied components are replaced by `bunny add`, not here. */

import { stat } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { readCliVersion } from "../../commands/version.ts"
import {
  CONFIG_FILENAME,
  DEFAULT_ALIAS,
  DEFAULT_BASE_DIR,
  DEFAULT_REGISTRY_URL,
  LOCK_FILENAME,
  SCHEMA_URL,
} from "../../config/index.ts"
import { transformSources } from "../edits.ts"
import type { CodemodPlan } from "../index.ts"
import type { RenameOptions } from "./rule.ts"

const RULE = fileURLToPath(new URL("./rule.ts", import.meta.url))
const SOURCE = /\.[cm]?[jt]sx?$/

/** Defaults that change what clients see or where data lives. The type checker can't catch these. */
const DEFAULTS: Readonly<Record<string, string>> = {
  session:
    "session: the cookie `hyper.sid` is now `bunny.sid`, and the table `hyper_sessions` is now `bunny_sessions`. Everyone is signed out once unless you keep the old names.",
  oauth: "oauth: the cookie `hyper.oauth` is now `bunny.oauth`.",
  cache: "cache: the table and file names changed, so the cache starts empty.",
  "rate-limit": "rate-limit: the table and file names changed, so counters start at zero.",
  idempotency:
    "idempotency: the tables changed. Rename the old ones if a request may be replayed across the deploy.",
  "dev-mcp": "dev-mcp: the path `/.hyper/mcp` is now `/.bunny/mcp`. Update your MCP clients.",
  "auth-jwt": "auth-jwt: the default `WWW-Authenticate` realm is now `bunny`.",
  client: 'client: TanStack Query keys now start with "bunny".',
}

interface HyperConfig {
  readonly alias?: string
  readonly baseDir?: string
  readonly [key: string]: unknown
}

export async function planHyperToBunny(cwd: string): Promise<CodemodPlan> {
  const read = (path: string) => Bun.file(join(cwd, path)).text()
  const files = await projectFiles(cwd)
  const writes = new Map<string, string>()
  const moves: { from: string; to: string }[] = []
  const notes: string[] = []

  const config = files.includes("hyper.config.json")
    ? (JSON.parse(await read("hyper.config.json")) as HyperConfig)
    : {}
  const fromAlias = config.alias ?? "@hyper"
  const fromDir = (config.baseDir ?? "src/hyper").replace(/^\.\//, "").replace(/\/+$/, "")
  const alias = [fromAlias, fromAlias === "@hyper" ? DEFAULT_ALIAS : fromAlias] as const
  const baseDir = [fromDir, fromDir === "src/hyper" ? DEFAULT_BASE_DIR : fromDir] as const

  const move = async (from: string, to: string): Promise<boolean> => {
    if (from === to || !(await exists(join(cwd, from)))) return false
    if (await exists(join(cwd, to))) {
      notes.push(`${from} and ${to} both exist. Merge them by hand; ${from} was left alone.`)
      return false
    }
    moves.push({ from, to })
    return true
  }

  if (await move("hyper.config.json", CONFIG_FILENAME)) {
    const next = {
      ...config,
      registryUrl: DEFAULT_REGISTRY_URL,
      baseDir: baseDir[1],
      alias: alias[1],
    }
    if ("$schema" in next) next.$schema = SCHEMA_URL
    writes.set("hyper.config.json", `${JSON.stringify(next, null, 2)}\n`)
  }
  let components: string[] = []
  if (await move("hyper.lock.json", LOCK_FILENAME)) {
    const lock = JSON.parse(await read("hyper.lock.json")) as { components?: object }
    components = Object.keys(lock.components ?? {}).map((c) => c.replaceAll("hyper", "bunny"))
  }
  await move(baseDir[0], baseDir[1])

  // Copied components are replaced as a whole afterwards.
  const own = files.filter((path) => !path.startsWith(`${baseDir[0]}/`))
  const sources = new Map<string, string>()
  await Promise.all(
    own
      .filter((path) => SOURCE.test(path))
      .map(async (path) => {
        const text = await read(path)
        if (/hyper/i.test(text) || text.includes(`${alias[0]}/`)) sources.set(path, text)
      }),
  )
  const options: Omit<RenameOptions, "paths"> = { alias, baseDir }
  // Sorted, so two runs over the same project print the same thing.
  const sorted = new Map([...sources].sort(([a], [b]) => (a < b ? -1 : 1)))
  const { changed, failed } = await transformSources(sorted, RULE, { ...options })
  for (const [path, text] of changed) writes.set(path, text)

  for (const path of own) {
    const name = path.slice(path.lastIndexOf("/") + 1)
    if (!/^(?:tsconfig.*\.json|package\.json|\.gitignore)$/.test(name)) continue
    const before = await read(path)
    const after =
      name === "package.json"
        ? renameManifest(before, await readCliVersion())
        : name === ".gitignore"
          ? before.replace(/^(\/?)\.hyper(\/?)$/gm, "$1.bunny$2")
          : before
              .replaceAll(`"${alias[0]}/`, `"${alias[1]}/`)
              .replaceAll(`${baseDir[0]}/`, `${baseDir[1]}/`)
    if (after !== before) writes.set(path, after)
  }

  const variables = [...sorted].filter(([, text]) =>
    /HYPER_(?:REGISTRY_URL|NO_BANNER|SKIP_LISTEN)/.test(text),
  )
  if (variables.length > 0) {
    notes.push(
      `Environment variables that start with HYPER_ now start with BUNNY_. Found in: ${variables.map(([path]) => path).join(", ")}`,
    )
  }
  for (const component of components) {
    const note = DEFAULTS[component]
    if (note) notes.push(note)
  }
  if (components.length > 0) {
    notes.push(
      `Replace the copied components next: bun install && bunx bunny add ${components.join(" ")} --force`,
    )
  }
  return { writes, moves, notes, failed }
}

/** Renames the CLI dependency in place and the `hyper` command in scripts. */
function renameManifest(text: string, cliVersion: string): string {
  if (!/hyper/.test(text)) return text
  const manifest = JSON.parse(text) as Record<string, unknown>
  for (const field of ["dependencies", "devDependencies"]) {
    const dependencies = manifest[field]
    if (typeof dependencies !== "object" || dependencies === null) continue
    manifest[field] = Object.fromEntries(
      Object.entries(dependencies).map(([name, version]) =>
        name === "@usehyper/cli" ? ["@bunnyts/cli", `^${cliVersion}`] : [name, version],
      ),
    )
  }
  if (typeof manifest.scripts === "object" && manifest.scripts !== null) {
    manifest.scripts = Object.fromEntries(
      Object.entries(manifest.scripts).map(([name, script]) => [
        name,
        String(script).replace(/(^|[\s&|;(])hyper(?=\s|$)/g, "$1bunny"),
      ]),
    )
  }
  const indent = /^([ \t]+)"/m.exec(text)?.[1] ?? "  "
  return `${JSON.stringify(manifest, null, indent)}\n`
}

/** Tracked and new files, as git sees them. Without git, everything outside `node_modules`. */
async function projectFiles(cwd: string): Promise<string[]> {
  const git = Bun.spawnSync(["git", "ls-files", "-z", "-co", "--exclude-standard"], { cwd })
  const listed = git.success
    ? git.stdout.toString().split("\0").filter(Boolean)
    : await Array.fromAsync(new Bun.Glob("**/*").scan({ cwd, dot: true }))
  const paths = [...new Set(listed.map((path) => path.replaceAll("\\", "/")))]
    .filter((path) => !/(?:^|\/)(?:node_modules|\.git|dist)\//.test(path))
    .sort()
  // Deleted files stay in git's index until the deletion is staged.
  const present = await Promise.all(paths.map((path) => exists(join(cwd, path))))
  return paths.filter((_, i) => present[i])
}

async function exists(path: string): Promise<boolean> {
  return await stat(path).then(
    () => true,
    () => false,
  )
}
