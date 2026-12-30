/**
 * Brings Warren's index of one repository up to date: lists the files, hashes them,
 * reads the declarations and imports of the ones that changed, and sends only those.
 *
 * What changed is decided by content hash alone. A run that stops half way sends nothing
 * twice in vain: starting again finds the hashes it already stored.
 */
import { realpath } from "node:fs/promises"
import {
  ComputeFailure,
  ComputeRequest,
  MAX_COMPUTE_OUTPUT_BYTES,
  MAX_COMPUTE_RESULTS,
} from "bunny-warren/compute"
import {
  type FileInput,
  MAX_BATCH_FILES,
  MAX_BATCH_UNCHANGED,
  MAX_FILES_PER_REPOSITORY,
} from "bunny-warren/repository"
import { findSecret } from "bunny-warren/secrets"
import type { ComputeRegistry } from "../backend.ts"
import { resolveInside } from "../paths.ts"
import type { IndexClient, SnapshotCounts, StoredFile } from "./client.ts"
import { isAliasConfig, isPackageManifest, isSensitive, isSource, languageOf } from "./languages.ts"
import { type ParsedFile, parseSource } from "./parse.ts"
import {
  type AliasConfig,
  isRelative,
  type PackageManifest,
  readAliases,
  readManifest,
  Resolver,
} from "./resolve.ts"

/** A source file larger than this is stored without symbols or imports. */
export const MAX_PARSED_BYTES = 2 * 1024 * 1024
const MAX_MANIFEST_BYTES = 1024 * 1024
/** Below Warren's 256 KiB body limit, with room for the envelope. */
const MAX_BATCH_BYTES = 180 * 1024
const HASH_CHUNK = 400

export interface IndexOptions {
  readonly client: IndexClient
  /** Lists and hashes the files. Its roots decide what may be read at all. */
  readonly registry: ComputeRegistry
  /** Absolute path of the repository's work tree. */
  readonly root: string
  /** Name of the repository in Warren. Created when it does not exist. */
  readonly name: string
  /** Globs of paths to leave out, on top of what `.gitignore` already hides. */
  readonly exclude?: readonly string[]
  /** Send every file again, whatever its hash. */
  readonly full?: boolean
  readonly signal?: AbortSignal
  readonly onLog?: (message: string) => void
}

export interface IndexReport {
  readonly repositoryId: string
  readonly snapshotId: string
  /** `git` when `.gitignore` was honoured, `walk` when the directories were read. */
  readonly source: "git" | "walk"
  readonly commit: string | null
  readonly branch: string | null
  readonly listed: number
  readonly skipped: {
    readonly binary: number
    /** Files whose name suggests credentials. Never opened. */
    readonly sensitive: number
    /** Listed, then gone or unreadable when hashed. */
    readonly vanished: number
  }
  /** Files sent in full because their content is new or different. */
  readonly sent: number
  /** Files sent again with the same content because an import now leads elsewhere. */
  readonly reresolved: number
  /** Files only marked as still present. */
  readonly unchanged: number
  /** Source files read by the parser in this run. */
  readonly parsed: number
  /** Files stored without symbols because one looked like a credential. */
  readonly withheld: number
  /** Files that had more symbols or imports than one file may store. */
  readonly truncated: number
  readonly batches: number
  /** What Warren stored when the run completed. */
  readonly counts: SnapshotCounts
  readonly durationMs: number
}

interface Listed {
  readonly path: string
  readonly bytes: number
}

interface Hashed extends Listed {
  readonly hash: string
}

export async function indexRepository(options: IndexOptions): Promise<IndexReport> {
  const started = performance.now()
  const { client, registry, name } = options
  const signal = options.signal ?? new AbortController().signal
  const log = options.onLog ?? (() => {})
  const compute = async (
    capability: string,
    input: Record<string, unknown>,
    limits: { maxResults: number },
  ) =>
    registry.execute(
      `index-${name}`,
      ComputeRequest.parse({
        schemaVersion: 1,
        capability,
        input: { root: options.root, ...input },
        limits: { maxOutputBytes: MAX_COMPUTE_OUTPUT_BYTES, ...limits },
        deadlineMs: 120_000,
      }),
      signal,
    )

  // The first compute request is what checks the root against the authorised directories.
  const listing = await list(compute, options.exclude)
  const root = await realpath(options.root)
  const head = await position(compute)

  const repository = await client.repository(name)
  const snapshot = await client.start(repository.id, {
    ...(head.commit !== null && { commit: head.commit }),
    ...(head.branch !== null && { branch: head.branch }),
  })
  const stored = await client.files(repository.id, signal)

  const wanted = listing.files.filter((file) => !file.binary && !isSensitive(file.path))
  if (wanted.length > MAX_FILES_PER_REPOSITORY) {
    throw new Error(`the repository has more than ${MAX_FILES_PER_REPOSITORY} files to index`)
  }
  const current = await hashAll(compute, wanted, signal)
  log(`listed ${listing.files.length} files, hashed ${current.size}`)

  const read = async (path: string, limit: number): Promise<Uint8Array | null> => {
    const target = await resolveInside(root, path)
    if (target === null) return null
    const file = Bun.file(target)
    if (file.size > limit) return null
    return file.bytes().catch(() => null)
  }
  const decoder = new TextDecoder()

  const manifests: PackageManifest[] = []
  const configs: AliasConfig[] = []
  for (const path of current.keys()) {
    const manifest = isPackageManifest(path)
    if (!manifest && !isAliasConfig(path)) continue
    const bytes = await read(path, MAX_MANIFEST_BYTES)
    if (bytes === null) continue
    const text = decoder.decode(bytes)
    if (manifest) {
      const declared = readManifest(path, text)
      if (declared !== null) manifests.push(declared)
    } else {
      const aliases = readAliases(path, text)
      if (aliases !== null) configs.push(aliases)
    }
  }
  const now = new Resolver(new Set(current.keys()), manifests, configs)

  let parsedCount = 0
  let truncated = 0
  /** A file's bytes as they are now, hashed here so the hash matches what was parsed. */
  const open = async (
    file: Hashed,
  ): Promise<{ file: Hashed; parsed: ParsedFile | null } | null> => {
    if (!isSource(file.path) || file.bytes > MAX_PARSED_BYTES) return { file, parsed: null }
    const bytes = await read(file.path, MAX_PARSED_BYTES)
    if (bytes === null)
      return (await resolveInside(root, file.path)) === null ? null : { file, parsed: null }
    const hash = new Bun.CryptoHasher("sha256").update(bytes).digest("hex")
    const parsed = parseSource(file.path, decoder.decode(bytes))
    parsedCount++
    if (parsed.truncated) truncated++
    return { file: { path: file.path, bytes: bytes.byteLength, hash }, parsed }
  }

  const changed: Hashed[] = []
  const same: Hashed[] = []
  for (const file of current.values()) {
    const before = stored.get(file.path)
    if (options.full !== true && before !== undefined && before.hash === file.hash) same.push(file)
    else changed.push(file)
  }

  // An unchanged file can still need sending: its imports may now lead somewhere else.
  const reresolve = await staleImports({
    same,
    now,
    current: new Set(current.keys()),
    before: previousPaths(stored, snapshot.startedAt),
    manifestsChanged:
      changed.some((file) => decidesImports(file.path)) ||
      [...stored.keys()].some((path) => decidesImports(path) && !current.has(path)),
    open,
    signal,
  })

  let withheld = 0
  const describe = (file: Hashed, parsed: ParsedFile | null): FileInput => {
    const bare: FileInput = {
      path: file.path,
      hash: file.hash,
      bytes: file.bytes,
      language: languageOf(file.path),
      symbols: [],
      edges: [],
    }
    if (parsed === null) return bare
    const input: FileInput = {
      ...bare,
      symbols: [...parsed.symbols],
      edges: parsed.imports.map((dependency) => {
        const toPath = now.resolve(file.path, dependency.specifier)
        return { ...dependency, ...(toPath !== undefined && { toPath }) }
      }),
    }
    // Warren refuses a whole batch that carries a credential, so the file goes without.
    if (findSecret({ symbols: input.symbols, edges: input.edges }) !== null) {
      withheld++
      return bare
    }
    return input
  }

  let batches = 0
  let vanished = wanted.length - current.size
  let pending: FileInput[] = []
  let pendingBytes = 0
  const flush = async (): Promise<void> => {
    if (pending.length === 0) return
    signal.throwIfAborted()
    await client.batch(repository.id, snapshot.id, { files: pending, unchanged: [] })
    batches++
    pending = []
    pendingBytes = 0
  }
  const send = async (input: FileInput): Promise<void> => {
    const size = Buffer.byteLength(JSON.stringify(input)) + 1
    if (pending.length >= MAX_BATCH_FILES || pendingBytes + size > MAX_BATCH_BYTES) await flush()
    pending.push(input)
    pendingBytes += size
  }

  let sent = 0
  for (const listed of changed) {
    signal.throwIfAborted()
    const opened = await open(listed)
    if (opened === null) {
      vanished++
      continue
    }
    await send(describe(opened.file, opened.parsed))
    sent++
  }
  for (const { file, parsed } of reresolve.resend) await send(describe(file, parsed))
  await flush()

  const resent = new Set(reresolve.resend.map((entry) => entry.file.path))
  const untouched = same.map((file) => file.path).filter((path) => !resent.has(path))
  for (let at = 0; at < untouched.length;) {
    signal.throwIfAborted()
    const chunk: string[] = []
    let bytes = 0
    while (
      at < untouched.length &&
      chunk.length < MAX_BATCH_UNCHANGED &&
      bytes + untouched[at]!.length * 3 + 4 <= MAX_BATCH_BYTES
    ) {
      bytes += untouched[at]!.length * 3 + 4
      chunk.push(untouched[at++]!)
    }
    const outcome = await client.batch(repository.id, snapshot.id, { files: [], unchanged: chunk })
    batches++
    // Another writer removed them in between. Send them in full so they are not lost.
    for (const path of outcome.unknown) {
      const opened = await open(current.get(path)!)
      if (opened !== null) await send(describe(opened.file, opened.parsed))
    }
    await flush()
  }

  const done = await client.complete(repository.id, snapshot.id)
  if (done.counts === null) throw new Error("warren completed the run without counts")
  return {
    repositoryId: repository.id,
    snapshotId: snapshot.id,
    source: listing.source,
    commit: head.commit,
    branch: head.branch,
    listed: listing.files.length,
    skipped: {
      binary: listing.files.filter((file) => file.binary).length,
      sensitive: listing.files.filter((file) => !file.binary && isSensitive(file.path)).length,
      vanished,
    },
    sent,
    reresolved: reresolve.resend.length,
    unchanged: untouched.length,
    parsed: parsedCount,
    withheld,
    truncated,
    batches,
    counts: done.counts,
    durationMs: Math.round(performance.now() - started),
  }
}

type Compute = (
  capability: string,
  input: Record<string, unknown>,
  limits: { maxResults: number },
) => Promise<{ output: Record<string, unknown>; truncated: boolean }>

interface Listing {
  readonly source: "git" | "walk"
  readonly files: readonly (Listed & { readonly binary: boolean })[]
}

async function list(compute: Compute, exclude: readonly string[] | undefined): Promise<Listing> {
  const files: (Listed & { binary: boolean })[] = []
  let source: "git" | "walk" = "walk"
  let cursor: string | undefined
  do {
    const { output } = await compute(
      "filesystem.scan",
      {
        ...(exclude !== undefined && exclude.length > 0 && { exclude }),
        ...(cursor !== undefined && { cursor }),
      },
      { maxResults: MAX_COMPUTE_RESULTS },
    )
    const page = output as {
      source: "git" | "walk"
      files: (Listed & { binary: boolean })[]
      nextCursor?: string
    }
    source = page.source
    files.push(...page.files)
    if (page.nextCursor !== undefined && page.files.length === 0) {
      throw new Error("the file listing made no progress")
    }
    cursor = page.nextCursor
  } while (cursor !== undefined)
  return { source, files }
}

/** Where the work tree is in git. Both are null when git cannot say. */
async function position(
  compute: Compute,
): Promise<{ commit: string | null; branch: string | null }> {
  try {
    const { output } = await compute("repository.diff", {}, { maxResults: 1 })
    const { head, branch } = output as { head: string | null; branch: string | null }
    return {
      commit: head,
      // A name Warren would refuse is left out; the commit still says where the run was.
      branch: branch !== null && branch.length <= 200 && !/\p{Cc}/u.test(branch) ? branch : null,
    }
  } catch (err) {
    if (
      err instanceof ComputeFailure &&
      (err.code === "unsupported" || err.code === "invalid_input")
    ) {
      return { commit: null, branch: null }
    }
    throw err
  }
}

async function hashAll(
  compute: Compute,
  files: readonly Listed[],
  signal: AbortSignal,
): Promise<Map<string, Hashed>> {
  const hashed = new Map<string, Hashed>()
  let queue = files.map((file) => file.path)
  while (queue.length > 0) {
    signal.throwIfAborted()
    const chunk = queue.slice(0, HASH_CHUNK)
    const { output } = await compute("content.hash", { paths: chunk }, { maxResults: HASH_CHUNK })
    const answers = (output as { files: { path: string; sha256?: string; bytes?: number }[] }).files
    if (answers.length === 0) throw new Error("hashing made no progress")
    for (const answer of answers) {
      if (answer.sha256 !== undefined && answer.bytes !== undefined) {
        hashed.set(answer.path, { path: answer.path, bytes: answer.bytes, hash: answer.sha256 })
      }
    }
    // A result cut short answers the first paths only; the rest go round again.
    queue = queue.slice(answers.length)
  }
  return hashed
}

/**
 * The paths the index held before this run began. A resumed run has already stored some
 * files, and counting those as "before" would hide the imports they changed.
 */
/** Files that say where a non-relative import leads: a change to one can move any of them. */
const decidesImports = (path: string): boolean => isPackageManifest(path) || isAliasConfig(path)

function previousPaths(stored: ReadonlyMap<string, StoredFile>, runStartedAt: string): Set<string> {
  const start = Date.parse(runStartedAt)
  const paths = new Set<string>()
  for (const file of stored.values()) {
    if (Date.parse(file.indexedAt) < start) paths.add(file.path)
  }
  return paths
}

interface Opened {
  readonly file: Hashed
  readonly parsed: ParsedFile | null
}

/**
 * Unchanged files whose imports resolve differently than when they were stored: a file
 * they import appeared or went away, or a package manifest changed. Reading them is only
 * needed when one of those happened.
 */
async function staleImports(input: {
  same: readonly Hashed[]
  now: Resolver
  current: ReadonlySet<string>
  before: ReadonlySet<string>
  manifestsChanged: boolean
  open: (file: Hashed) => Promise<Opened | null>
  signal: AbortSignal
}): Promise<{ resend: Opened[] }> {
  const { now, before, current } = input
  const then = now.over(before)
  // Resolution depends on which paths exist, so the same paths mean the same answers.
  const moved = before.size !== current.size || [...before].some((path) => !current.has(path))
  if (!moved && !input.manifestsChanged) return { resend: [] }

  const resend: Opened[] = []
  for (const file of input.same) {
    if (!isSource(file.path)) continue
    input.signal.throwIfAborted()
    const opened = await input.open(file)
    if (opened === null || opened.parsed === null) continue
    // The content moved on since it was hashed: it is no longer the stored file.
    if (opened.file.hash !== file.hash) {
      resend.push(opened)
      continue
    }
    const stale = opened.parsed.imports.some((dependency) =>
      input.manifestsChanged && !isRelative(dependency.specifier)
        ? true
        : now.resolve(file.path, dependency.specifier) !==
          then.resolve(file.path, dependency.specifier),
    )
    if (stale) resend.push(opened)
  }
  return { resend }
}
