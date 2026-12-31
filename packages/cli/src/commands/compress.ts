/**
 * `bunny compress <dir>` — write `.zst`, `.br`, and `.gz` files next to compressible
 * assets, for `staticFiles({ precompressed: true })`.
 *
 * Runs at build time, so it can use the slowest and smallest settings. Files that are
 * already up to date are left alone. Several files are compressed at once, off the main
 * thread; what is written and reported does not depend on that.
 *
 * Flags:
 *   --json   Machine-readable JSON output
 */

import { lstat, readFile, readdir, rm, stat, writeFile } from "node:fs/promises"
import { extname, join, relative, resolve } from "node:path"
import { brotliCompress, gzip, constants as zlib, zstdCompress } from "node:zlib"
import { type ParsedArgs, isJson } from "../args.ts"
import { createUI, resolveMode } from "../ui/index.ts"

const EXTENSIONS: ReadonlySet<string> = new Set(
  "css csv html ico js json map md mjs svg ttf txt wasm webmanifest xml".split(" "),
)
/** Below this, headers outweigh what compression saves. */
const MIN_BYTES = 1024

/** Files worked on together. Each holds one file and its three encodings in memory. */
const FILES_AT_ONCE = 16

/** A callback-style encoder as a promise. */
function encoded(
  run: (done: (error: Error | null, result: Buffer) => void) => void,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    run((error, result) => (error === null ? resolve(result) : reject(error)))
  })
}

/** The asynchronous forms run on the runtime's thread pool, so files do not queue behind each other. */
const ENCODERS: readonly (readonly [string, (body: Buffer) => Promise<Buffer>])[] = [
  [
    ".zst",
    (b) =>
      encoded((done) => zstdCompress(b, { params: { [zlib.ZSTD_c_compressionLevel]: 19 } }, done)),
  ],
  [
    ".br",
    (b) =>
      encoded((done) => brotliCompress(b, { params: { [zlib.BROTLI_PARAM_QUALITY]: 11 } }, done)),
  ],
  [".gz", (b) => encoded((done) => gzip(b, { level: 9 }, done))],
]

/** Doesn't follow symlinks, so nothing is written outside the directory. */
async function* assets(dir: string): AsyncGenerator<string> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) yield* assets(path)
    else if (entry.isFile() && EXTENSIONS.has(extname(path).slice(1).toLowerCase())) yield path
  }
}

export interface CompressResult {
  /** Relative to the compressed directory. */
  readonly written: readonly string[]
  readonly upToDate: number
  /** Total size of the compressed originals, and of the smallest version of each. */
  readonly originalBytes: number
  readonly smallestBytes: number
}

interface AssetOutcome {
  readonly written: readonly string[]
  readonly upToDate: number
  readonly originalBytes: number
  readonly smallestBytes: number
}

const NOTHING: AssetOutcome = { written: [], upToDate: 0, originalBytes: 0, smallestBytes: 0 }

/** Brings the three compressed copies of one asset up to date. */
async function compressAsset(dir: string, path: string): Promise<AssetOutcome> {
  const source = await stat(path)
  if (source.size < MIN_BYTES) {
    // The file may have been bigger when it was last compressed.
    for (const [ext] of ENCODERS) {
      const sidecar = await lstat(path + ext).catch(() => null)
      if (sidecar?.isSymbolicLink()) {
        throw new Error(
          `Refusing to modify symlinked compressed asset: ${relative(dir, path + ext)}`,
        )
      }
      await rm(path + ext, { force: true })
    }
    return NOTHING
  }
  const written: string[] = []
  let upToDate = 0
  let body: Buffer | null = null
  let smallest = source.size
  for (const [ext, encode] of ENCODERS) {
    const existing = await lstat(path + ext).catch(() => null)
    if (existing?.isSymbolicLink()) {
      throw new Error(
        `Refusing to write through symlinked compressed asset: ${relative(dir, path + ext)}`,
      )
    }
    if (existing?.isFile() && existing.mtimeMs >= source.mtimeMs) {
      smallest = Math.min(smallest, existing.size)
      upToDate++
      continue
    }
    body ??= await readFile(path)
    const encoded = await encode(body)
    if (encoded.byteLength >= source.size) {
      await rm(path + ext, { force: true })
      continue
    }
    await writeFile(path + ext, encoded)
    written.push(relative(dir, path + ext))
    smallest = Math.min(smallest, encoded.byteLength)
  }
  return { written, upToDate, originalBytes: source.size, smallestBytes: smallest }
}

/**
 * Runs `work` over `items`, at most `limit` at a time, taking them in order. After a
 * failure nothing new is started, and the failure reported is the one of the earliest
 * item, which is the one a one-at-a-time run would have stopped at.
 */
async function inOrder<T, R>(
  items: readonly T[],
  limit: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = []
  const failures: { readonly index: number; readonly error: unknown }[] = []
  let next = 0
  const lane = async (): Promise<void> => {
    while (failures.length === 0 && next < items.length) {
      const index = next++
      try {
        results[index] = await work(items[index] as T)
      } catch (error) {
        failures.push({ index, error })
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane))
  const first = failures.sort((a, b) => a.index - b.index)[0]
  if (first !== undefined) throw first.error
  return results
}

export async function compressDir(dir: string): Promise<CompressResult> {
  const paths: string[] = []
  for await (const path of assets(dir)) paths.push(path)

  const written: string[] = []
  let upToDate = 0
  let originalBytes = 0
  let smallestBytes = 0
  for (const outcome of await inOrder(paths, FILES_AT_ONCE, (path) => compressAsset(dir, path))) {
    written.push(...outcome.written)
    upToDate += outcome.upToDate
    originalBytes += outcome.originalBytes
    smallestBytes += outcome.smallestBytes
  }
  return { written: written.sort(), upToDate, originalBytes, smallestBytes }
}

export async function runCompress(args: ParsedArgs): Promise<number> {
  const ui = createUI(resolveMode(args.flags))
  const fail = (message: string, hint: string): number => {
    if (isJson(args.flags)) console.log(JSON.stringify({ error: message }))
    else ui.error(message, { hint })
    return 2
  }

  const target = args.positional[0]
  if (!target) {
    return fail(
      "No directory given",
      `Pass the folder you serve: ${ui.err.cmd("bunny compress public")}`,
    )
  }
  const dir = resolve(target)
  if (!(await stat(dir).catch(() => null))?.isDirectory()) {
    return fail(`Not a directory: "${target}"`, "Build your assets first, then compress them.")
  }

  const result = await compressDir(dir)
  if (isJson(args.flags)) {
    console.log(JSON.stringify(result, null, 2))
    return 0
  }
  const s = ui.out
  const kb = (n: number): string => `${(n / 1024).toFixed(1)} KB`
  if (result.written.length === 0) {
    console.log(
      `${s.green(s.sym.ok)} ${result.upToDate > 0 ? "Everything is up to date." : "Nothing to compress."}`,
    )
    return 0
  }
  console.log(
    `${s.green(s.sym.ok)} Wrote ${result.written.length} file(s). ${kb(result.originalBytes)} of assets now download as ${kb(result.smallestBytes)} at best.`,
  )
  return 0
}
