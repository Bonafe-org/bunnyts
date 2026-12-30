/**
 * Which files exist below a root (asked of git in a work tree, read from the directories
 * otherwise) and what one of them is, without ever leaving the root.
 */
import { lstat, readdir, stat } from "node:fs/promises"
import { join } from "node:path"
import { ComputeFailure } from "bunny-warren/compute"
import { isWorkTree, nulFields, runGit } from "../git.ts"
import { resolveInside } from "../paths.ts"
import type { RunContext } from "./runner.ts"

/** How much of a file is read to decide whether it is binary. */
export const SNIFF_BYTES = 8192

/** More files than this below one root or prefix is refused: narrow the request. */
export const MAX_LISTED_FILES = 500_000

const MAX_PATH_CHARS = 1024

/** Directories a walk never enters. In a git work tree `.gitignore` decides instead. */
const SKIPPED_DIRECTORIES: ReadonlySet<string> = new Set([".git", "node_modules"])

const BINARY_EXTENSIONS: ReadonlySet<string> = new Set(
  (
    "7z a avi avif bin bmp bz2 class dat db deb dll dmg dylib eot exe flac gif gz heic ico iso " +
    "jar jpeg jpg lib lockb mkv mov mp3 mp4 msi node o obj ogg otf pdf png psd pyc rar rpm so " +
    "sqlite tar tgz tiff ttf war wasm wav webm webp woff woff2 xz zip zst"
  ).split(" "),
)

export function hasBinaryExtension(path: string): boolean {
  const name = path.slice(path.lastIndexOf("/") + 1)
  const dot = name.lastIndexOf(".")
  return dot > 0 && BINARY_EXTENSIONS.has(name.slice(dot + 1).toLowerCase())
}

/** True when the first `SNIFF_BYTES` of `bytes` hold a NUL, which text does not. */
export function looksBinary(bytes: Uint8Array): boolean {
  return bytes.subarray(0, SNIFF_BYTES).includes(0)
}

/** Surrogates sort after U+FFFF, as their UTF-8 bytes do. */
function utf8Rank(unit: number): number {
  if (unit < 0xd800) return unit
  return unit < 0xe000 ? unit + 0x2000 : unit - 0x800
}

/** Orders paths by their UTF-8 bytes, so every backend pages through the same sequence. */
export function comparePaths(a: string, b: string): number {
  const shared = Math.min(a.length, b.length)
  for (let i = 0; i < shared; i++) {
    const x = a.charCodeAt(i)
    const y = b.charCodeAt(i)
    if (x !== y) return utf8Rank(x) - utf8Rank(y)
  }
  return a.length - b.length
}

/** A path the contract can carry. One that is not is left out rather than failing the lot. */
export function isListable(path: string): boolean {
  return path.length > 0 && path.length <= MAX_PATH_CHARS && !path.includes("\\")
}

const parentOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf("/")))

/** Says whether a path, or a directory above it, matches one of `globs`. */
function excluder(globs: readonly string[]): (path: string) => boolean {
  if (globs.length === 0) return () => false
  const matchers = globs.map((glob) => new Bun.Glob(glob))
  const matches = (path: string): boolean => matchers.some((m) => m.match(path))
  const directories = new Map<string, boolean>([["", false]])
  const directoryExcluded = (directory: string): boolean => {
    let excluded = directories.get(directory)
    if (excluded === undefined) {
      excluded = directoryExcluded(parentOf(directory)) || matches(directory)
      directories.set(directory, excluded)
    }
    return excluded
  }
  return (path) => directoryExcluded(parentOf(path)) || matches(path)
}

export interface Listing {
  readonly source: "git" | "walk"
  /** Relative to the root, sorted with `comparePaths`, no duplicates. */
  readonly paths: readonly string[]
}

export interface ListOptions {
  readonly prefix?: string | undefined
  readonly exclude?: readonly string[] | undefined
}

/**
 * Candidate files below `root` (already resolved). Entries may still turn out not to be
 * regular files, or to be links that leave the root: `FileInspector` settles that.
 */
export async function listFiles(
  root: string,
  options: ListOptions,
  signal: AbortSignal,
  context: RunContext,
): Promise<Listing> {
  const { prefix } = options
  if (prefix !== undefined) {
    const start = await resolveInside(root, prefix)
    if (start === null) return { source: "walk", paths: [] }
    if (!(await stat(start)).isDirectory()) {
      throw new ComputeFailure("invalid_input", "prefix is not a directory")
    }
  }
  const excluded = excluder(options.exclude ?? [])
  const git = { program: context.git, cwd: root, signal }
  // Both questions are put to git at once: starting it is most of the wait. Outside a
  // work tree the listing fails and is not looked at.
  const [workTree, listed] = await Promise.all([
    isWorkTree(git),
    gitFiles(git, prefix).then(
      (paths) => ({ paths }),
      (error: unknown) => ({ error }),
    ),
  ])
  let fromGit: string[] | null = null
  if (workTree) {
    if ("error" in listed) throw listed.error
    fromGit = listed.paths
  }
  const found = fromGit ?? (await walk(root, prefix ?? "", excluded, signal))
  const paths = [...new Set(found)].filter((path) => isListable(path) && !excluded(path))
  if (paths.length > MAX_LISTED_FILES) throw tooManyFiles()
  paths.sort(comparePaths)
  return { source: fromGit === null ? "walk" : "git", paths }
}

function tooManyFiles(): ComputeFailure {
  return new ComputeFailure(
    "resource_exhausted",
    `more than ${MAX_LISTED_FILES} files; narrow the request with prefix`,
  )
}

/** Tracked and untracked files that `.gitignore` does not hide. */
async function gitFiles(
  git: { program: string; cwd: string; signal: AbortSignal },
  prefix: string | undefined,
): Promise<string[]> {
  const { exitCode, stdout } = await runGit(
    [
      "ls-files",
      "-z",
      "--cached",
      "--others",
      "--exclude-standard",
      ...(prefix === undefined ? [] : ["--", prefix]),
    ],
    git,
  )
  if (exitCode !== 0) throw new ComputeFailure("backend_failed", "git could not list the files")
  return nulFields(stdout)
}

async function walk(
  root: string,
  start: string,
  excluded: (path: string) => boolean,
  signal: AbortSignal,
): Promise<string[]> {
  const found: string[] = []
  const pending = [start]
  for (let directory = pending.pop(); directory !== undefined; directory = pending.pop()) {
    signal.throwIfAborted()
    let entries
    try {
      entries = await readdir(directory === "" ? root : join(root, directory), {
        withFileTypes: true,
      })
    } catch {
      continue // Unreadable or gone since it was listed: nothing to report from it.
    }
    for (const entry of entries) {
      const path = directory === "" ? entry.name : `${directory}/${entry.name}`
      if (entry.isDirectory()) {
        // A linked directory is not one here, so a link cannot lead the walk away or in circles.
        if (!SKIPPED_DIRECTORIES.has(entry.name) && !excluded(path)) pending.push(path)
      } else if (entry.isFile() || entry.isSymbolicLink()) {
        found.push(path)
        if (found.length > MAX_LISTED_FILES) throw tooManyFiles()
      }
    }
  }
  return found
}

export interface FileFacts {
  /** Real location, inside the root. */
  readonly absolute: string
  readonly bytes: number
}

/** Looks at listed files one by one, remembering which directories are safe to read. */
export class FileInspector {
  readonly #root: string
  readonly #directories = new Map<string, Promise<boolean>>([["", Promise.resolve(true)]])

  constructor(root: string) {
    this.#root = root
  }

  /**
   * The regular file at `path`, or null when it is anything else: missing, a directory,
   * or reached through a link that ends outside the root.
   */
  async inspect(path: string): Promise<FileFacts | null> {
    if (!(await this.#directoryInside(parentOf(path)))) return null
    const absolute = join(this.#root, path)
    try {
      const info = await lstat(absolute)
      if (info.isFile()) return { absolute, bytes: info.size }
      if (!info.isSymbolicLink()) return null
      const target = await inside(this.#root, path)
      if (target === null) return null
      const linked = await stat(target)
      return linked.isFile() ? { absolute: target, bytes: linked.size } : null
    } catch {
      return null
    }
  }

  /** One check per directory, not per file: its real path must be inside the root. */
  #directoryInside(directory: string): Promise<boolean> {
    let known = this.#directories.get(directory)
    if (known === undefined) {
      known = inside(this.#root, directory).then((target) => target !== null)
      this.#directories.set(directory, known)
    }
    return known
  }
}

/** `resolveInside`, with "leaves the root" answered as "nothing there". */
async function inside(root: string, path: string): Promise<string | null> {
  try {
    return await resolveInside(root, path)
  } catch (err) {
    if (err instanceof ComputeFailure) return null
    throw err
  }
}
