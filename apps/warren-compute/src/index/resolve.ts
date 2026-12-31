/** Turns an import specifier into the file of the repository it names, when there is one. */
import { posix } from "node:path"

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

  constructor(paths: ReadonlySet<string>, manifests: readonly PackageManifest[]) {
    this.#paths = paths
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
    return new Resolver(paths, [...this.#packages.values()])
  }

  /** The file `specifier` names when written in `from`, or undefined for anything else. */
  resolve(from: string, specifier: string): string | undefined {
    if (isRelative(specifier)) {
      return this.#file(posix.join(posix.dirname(from), specifier))
    }
    if (specifier.startsWith("/") || specifier.includes(":")) return undefined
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
