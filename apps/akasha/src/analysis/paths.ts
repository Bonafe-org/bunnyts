/** Finds source files below a root, and refuses every path that leads out of it. */
import { lstat, readdir, realpath } from "node:fs/promises"
import { isAbsolute, join, relative, resolve, sep } from "node:path"
import { AkashaError } from "../errors.ts"

const SOURCE = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/i
const IGNORED_DIRECTORIES = new Set(["node_modules", "dist", "build", "coverage", "out"])

/** A path below the root, spelled with forward slashes. */
export function toProjectPath(root: string, absolute: string): string {
  return relative(root, absolute).split(sep).join("/")
}

/** Resolves links and returns the real path of an existing entry at or below `root`. */
export async function resolveInside(root: string, path: string): Promise<string> {
  const wanted = resolve(root, path)
  let real: string
  try {
    real = await realpath(wanted)
  } catch {
    throw new AkashaError("not_found", `${path} does not exist`)
  }
  const inside = relative(await realpath(root), real)
  if (inside.startsWith("..") || isAbsolute(inside)) {
    throw new AkashaError("invalid_input", `${path} is outside the project root`)
  }
  return real
}

export const isSourceFile = (path: string): boolean =>
  SOURCE.test(path) && !/\.d\.[mc]?ts$/i.test(path)

/** Source files at or below `path`, sorted, without following links or entering dependencies. */
export async function findSources(root: string, path: string, limit: number): Promise<string[]> {
  const start = await resolveInside(root, path)
  if ((await lstat(start)).isFile()) {
    if (!isSourceFile(start)) {
      throw new AkashaError("unsupported", `${path} is not a TypeScript or JavaScript file`)
    }
    return [start]
  }
  const found: string[] = []
  const walk = async (directory: string): Promise<void> => {
    const entries = await readdir(directory, { withFileTypes: true })
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (entry.name.startsWith(".")) continue
      const absolute = join(directory, entry.name)
      if (entry.isDirectory()) {
        if (!IGNORED_DIRECTORIES.has(entry.name)) await walk(absolute)
      } else if (entry.isFile() && isSourceFile(entry.name)) {
        if (found.length >= limit) {
          throw new AkashaError("invalid_input", `${path} holds more than ${limit} source files`)
        }
        found.push(absolute)
      }
    }
  }
  await walk(start)
  return found
}
