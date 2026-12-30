/** Turns an import specifier into the file of the repository it names, when there is one. */
import { posix } from "node:path"
import ts from "typescript"

const SOURCE_EXTENSIONS = ["ts", "tsx", "d.ts", "mts", "cts", "js", "jsx", "mjs", "cjs", "json"]
const INDEX_EXTENSIONS = ["ts", "tsx", "js", "jsx", "mts", "mjs"]
/** `./a.js` in TypeScript source usually names `./a.ts`. */
const WRITTEN_AS: Readonly<Record<string, readonly string[]>> = {
  js: ["ts", "tsx"],
  jsx: ["tsx"],
  mjs: ["mts"],
  cjs: ["cts"],
}
/** Export conditions, in the order this indexer prefers them: source before built output. */
const CONDITIONS = ["bun", "source", "import", "default", "types", "require"]

/** What the indexer needs from one `package.json` of the repository. */
export interface PackageManifest {
  /** Directory of the manifest, relative to the root. Empty for the root itself. */
  readonly directory: string
  readonly name: string
  readonly exports?: unknown
  readonly main?: string
}

/** Reads the fields that matter from a manifest's text. Null when it names no package. */
export function readManifest(path: string, text: string): PackageManifest | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof raw !== "object" || raw === null) return null
  const fields = raw as Record<string, unknown>
  const name = fields["name"]
  if (typeof name !== "string" || name === "") return null
  const main = fields["module"] ?? fields["main"]
  const directory = posix.dirname(path)
  return {
    directory: directory === "." ? "" : directory,
    name,
    ...(fields["exports"] !== undefined && { exports: fields["exports"] }),
    ...(typeof main === "string" && { main }),
  }
}

/** The path aliases one `tsconfig.json` or `jsconfig.json` declares for the files below it. */
export interface AliasConfig {
  /** Directory of the config, relative to the root. Empty for the root itself. */
  readonly directory: string
  /** Directory the targets are relative to, relative to the root. */
  readonly base: string
  /** True when the config sets `baseUrl`, which also lets bare specifiers name files there. */
  readonly bareFromBase: boolean
  /** `paths`, as written: a pattern with at most one `*`, and where it may lead. */
  readonly patterns: readonly (readonly [pattern: string, targets: readonly string[]])[]
}

/**
 * Reads `baseUrl` and `paths` from a config's text, comments and trailing commas
 * allowed. Null when it declares neither. `extends` is not followed: aliases inherited
 * from another config are not seen.
 */
export function readAliases(path: string, text: string): AliasConfig | null {
  const { config } = ts.parseConfigFileTextToJson(path, text) as { config?: unknown }
  if (typeof config !== "object" || config === null) return null
  const options = (config as Record<string, unknown>)["compilerOptions"]
  if (typeof options !== "object" || options === null) return null
  const { baseUrl, paths } = options as Record<string, unknown>
  const patterns: [string, string[]][] = []
  if (typeof paths === "object" && paths !== null && !Array.isArray(paths)) {
    for (const [pattern, targets] of Object.entries(paths)) {
      if (pattern.split("*").length > 2 || !Array.isArray(targets)) continue
      const usable = targets.filter(
        (target): target is string => typeof target === "string" && target.split("*").length <= 2,
      )
      if (usable.length > 0) patterns.push([pattern, usable])
    }
  }
  const bareFromBase = typeof baseUrl === "string"
  if (!bareFromBase && patterns.length === 0) return null
  const own = posix.dirname(path)
  const directory = own === "." ? "" : own
  const base = posix.normalize(posix.join(directory, bareFromBase ? (baseUrl as string) : "."))
  return { directory, base: base === "." ? "" : base, bareFromBase, patterns }
}

/** What `specifier` leads to under one config's `paths`, most specific pattern first. */
function aliased(config: AliasConfig, specifier: string): string[] {
  let best: { middle: string; targets: readonly string[]; fixed: number } | undefined
  for (const [pattern, targets] of config.patterns) {
    const star = pattern.indexOf("*")
    if (star === -1) {
      if (pattern === specifier) return targets.map((target) => posix.join(config.base, target))
      continue
    }
    const before = pattern.slice(0, star)
    const after = pattern.slice(star + 1)
    if (
      specifier.length >= before.length + after.length &&
      specifier.startsWith(before) &&
      specifier.endsWith(after) &&
      before.length > (best?.fixed ?? -1)
    ) {
      const middle = specifier.slice(before.length, specifier.length - after.length)
      best = { middle, targets, fixed: before.length }
    }
  }
  if (best === undefined) return []
  const { middle } = best
  return best.targets.map((target) => posix.join(config.base, target.replace("*", middle)))
}

export const isRelative = (specifier: string): boolean =>
  specifier === "." ||
  specifier === ".." ||
  specifier.startsWith("./") ||
  specifier.startsWith("../")

/** The first string an `exports` value leads to, following conditions in order. */
function target(value: unknown, depth = 0): string | undefined {
  if (typeof value === "string") return value
  if (depth > 4 || typeof value !== "object" || value === null) return undefined
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = target(item, depth + 1)
      if (found !== undefined) return found
    }
    return undefined
  }
  const conditions = value as Record<string, unknown>
  for (const condition of CONDITIONS) {
    const found = target(conditions[condition], depth + 1)
    if (found !== undefined) return found
  }
  return undefined
}

/** What `subpath` (`.` or `./x`) of a package maps to, as a path inside the package. */
function exported(manifest: PackageManifest, subpath: string): string | undefined {
  const { exports } = manifest
  if (exports === undefined) return subpath === "." ? (manifest.main ?? "./index") : subpath
  if (typeof exports === "string" || Array.isArray(exports)) {
    return subpath === "." ? target(exports) : undefined
  }
  if (typeof exports !== "object" || exports === null) return undefined
  const map = exports as Record<string, unknown>
  // Without a key starting with ".", the object is a set of conditions for the root.
  if (!Object.keys(map).some((key) => key.startsWith("."))) {
    return subpath === "." ? target(map) : undefined
  }
  if (map[subpath] !== undefined) return target(map[subpath])
  for (const [pattern, value] of Object.entries(map)) {
    const star = pattern.indexOf("*")
    if (star === -1) continue
    const before = pattern.slice(0, star)
    const after = pattern.slice(star + 1)
    if (
      subpath.length >= before.length + after.length &&
      subpath.startsWith(before) &&
      subpath.endsWith(after)
    ) {
      const middle = subpath.slice(before.length, subpath.length - after.length)
      return target(value)?.replace("*", middle)
    }
  }
  return undefined
}

/** Resolves specifiers against one set of files and the packages declared among them. */
export class Resolver {
  readonly #paths: ReadonlySet<string>
  readonly #packages: ReadonlyMap<string, PackageManifest>
  /** Deepest directory first, so the config nearest a file is the one that applies. */
  readonly #configs: readonly AliasConfig[]

  constructor(
    paths: ReadonlySet<string>,
    manifests: readonly PackageManifest[],
    configs: readonly AliasConfig[] = [],
  ) {
    this.#paths = paths
    this.#configs = [...configs].sort(
      (a, b) => b.directory.length - a.directory.length || (a.directory < b.directory ? -1 : 1),
    )
    const packages = new Map<string, PackageManifest>()
    // In path order, so two manifests claiming one name always resolve the same way.
    for (const manifest of [...manifests].sort((a, b) =>
      a.directory < b.directory ? -1 : a.directory > b.directory ? 1 : 0,
    )) {
      if (!packages.has(manifest.name)) packages.set(manifest.name, manifest)
    }
    this.#packages = packages
  }

  /** The same packages over another set of files. */
  over(paths: ReadonlySet<string>): Resolver {
    return new Resolver(paths, [...this.#packages.values()], this.#configs)
  }

  /** The file `specifier` names when written in `from`, or undefined for anything else. */
  resolve(from: string, specifier: string): string | undefined {
    if (isRelative(specifier)) {
      return this.#file(posix.join(posix.dirname(from), specifier))
    }
    if (specifier.startsWith("/") || specifier.includes(":")) return undefined
    // As TypeScript does: the nearest config's aliases come before packages.
    const config = this.#configs.find(
      ({ directory }) => directory === "" || from.startsWith(`${directory}/`),
    )
    if (config !== undefined) {
      for (const candidate of aliased(config, specifier)) {
        const found = this.#file(candidate)
        if (found !== undefined) return found
      }
      if (config.bareFromBase) {
        const found = this.#file(posix.join(config.base, specifier))
        if (found !== undefined) return found
      }
    }
    const parts = specifier.split("/")
    const name = specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]!
    const manifest = this.#packages.get(name)
    if (manifest === undefined) return undefined
    const rest = specifier.slice(name.length)
    const inside = exported(manifest, rest === "" ? "." : `.${rest}`)
    if (inside === undefined) return undefined
    return this.#file(posix.join(manifest.directory, inside))
  }

  /** `base` as a file of the set: as written, with an extension, or as a directory. */
  #file(base: string): string | undefined {
    const path = posix.normalize(base)
    if (path === ".." || path.startsWith("../") || path.startsWith("/")) return undefined
    const clean = path === "." ? "" : path.replace(/\/$/, "")
    if (clean !== "" && this.#paths.has(clean)) return clean
    const dot = clean.lastIndexOf(".")
    const written = dot === -1 ? undefined : WRITTEN_AS[clean.slice(dot + 1)]
    for (const extension of written ?? []) {
      const candidate = `${clean.slice(0, dot)}.${extension}`
      if (this.#paths.has(candidate)) return candidate
    }
    if (clean !== "") {
      for (const extension of SOURCE_EXTENSIONS) {
        const candidate = `${clean}.${extension}`
        if (this.#paths.has(candidate)) return candidate
      }
    }
    for (const extension of INDEX_EXTENSIONS) {
      const candidate = clean === "" ? `index.${extension}` : `${clean}/index.${extension}`
      if (this.#paths.has(candidate)) return candidate
    }
    return undefined
  }
}
