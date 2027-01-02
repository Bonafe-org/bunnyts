/**
 * The repository index: files, the symbols they declare and what they import.
 *
 * An indexer writes it in runs (snapshots). A run only adds and replaces per-file facts
 * until it completes; files it did not see are removed in the completing transaction,
 * so a run that dies half way never takes the previous index with it. No file contents
 * are stored.
 */
import type { SQL } from "bun"
import type { Actor } from "../domain/actor.ts"
import { buildEnvelope } from "../domain/envelope.ts"
import { WarrenError } from "../errors.ts"
import { appendEvent } from "../events/publish.ts"
import {
  type EdgeKind,
  escapeLike,
  MAX_DUPLICATE_PATHS,
  MAX_FILES_PER_REPOSITORY,
  MAX_REPOSITORIES_PER_PROJECT,
  type SnapshotBatch,
  type StartSnapshot,
  type SymbolKind,
} from "./domain.ts"

type Row = Record<string, unknown>
const iso = (v: unknown): string | null =>
  v === null || v === undefined ? null : new Date(v as string).toISOString()

interface Ctx {
  readonly projectId: string
  readonly actor: Actor
  readonly correlationId: string
}

export interface Repository {
  readonly id: string
  readonly projectId: string
  readonly name: string
  readonly createdBy: string
  readonly createdAt: string
}

export interface SnapshotCounts {
  readonly files: number
  readonly symbols: number
  readonly edges: number
  readonly added: number
  readonly changed: number
  readonly removed: number
  readonly unchanged: number
}

export interface Snapshot {
  readonly id: string
  readonly repositoryId: string
  readonly state: "building" | "complete" | "abandoned"
  readonly commit: string | null
  readonly branch: string | null
  readonly startedBy: string
  readonly startedAt: string
  readonly finishedAt: string | null
  /** Set once the run is complete. */
  readonly counts: SnapshotCounts | null
}

export interface IndexedFile {
  readonly path: string
  readonly hash: string
  readonly bytes: number
  readonly language: string
  readonly indexedAt: string
}

export interface IndexedSymbol {
  readonly path: string
  readonly name: string
  readonly kind: SymbolKind
  readonly exported: boolean
  readonly startLine: number
  readonly endLine: number
  readonly signatureHash: string | null
}

export interface IndexedEdge {
  readonly path: string
  readonly specifier: string
  readonly kind: EdgeKind
  readonly toPath: string | null
}

function toRepository(r: Row): Repository {
  return {
    id: String(r["id"]),
    projectId: String(r["project_id"]),
    name: String(r["name"]),
    createdBy: String(r["created_by"]),
    createdAt: iso(r["created_at"])!,
  }
}

function toSnapshot(r: Row): Snapshot {
  return {
    id: String(r["id"]),
    repositoryId: String(r["repository_id"]),
    state: r["state"] as Snapshot["state"],
    commit: (r["commit_id"] as string | null) ?? null,
    branch: (r["branch"] as string | null) ?? null,
    startedBy: String(r["started_by"]),
    startedAt: iso(r["started_at"])!,
    finishedAt: iso(r["finished_at"]),
    counts:
      r["state"] !== "complete"
        ? null
        : {
            files: Number(r["files_total"]),
            symbols: Number(r["symbols_total"]),
            edges: Number(r["edges_total"]),
            added: Number(r["files_added"]),
            changed: Number(r["files_changed"]),
            removed: Number(r["files_removed"]),
            unchanged: Number(r["files_unchanged"]),
          },
  }
}

const toFile = (r: Row): IndexedFile => ({
  path: String(r["path"]),
  hash: String(r["content_hash"]),
  bytes: Number(r["bytes"]),
  language: String(r["language"]),
  indexedAt: iso(r["indexed_at"])!,
})

const toSymbol = (r: Row): IndexedSymbol => ({
  path: String(r["path"]),
  name: String(r["name"]),
  kind: r["kind"] as SymbolKind,
  exported: r["exported"] === true,
  startLine: Number(r["start_line"]),
  endLine: Number(r["end_line"]),
  signatureHash: (r["signature_hash"] as string | null) ?? null,
})

const toEdge = (r: Row): IndexedEdge => ({
  path: String(r["path"]),
  specifier: String(r["specifier"]),
  kind: r["kind"] as EdgeKind,
  toPath: (r["to_path"] as string | null) ?? null,
})

/** The repository, only if it belongs to the project: another project's id is not found. */
export async function getRepository(
  sql: SQL,
  projectId: string,
  id: string,
  lock = false,
): Promise<Repository> {
  const rows = (
    lock
      ? await sql`
          SELECT * FROM repository WHERE id = ${id} AND project_id = ${projectId} FOR UPDATE`
      : await sql`SELECT * FROM repository WHERE id = ${id} AND project_id = ${projectId}`
  ) as Row[]
  if (rows[0] === undefined) throw new WarrenError(404, "not_found", "repository not found")
  return toRepository(rows[0])
}

/** Creates a repository. Repeating the name returns the one that exists. */
export async function createRepository(
  sql: SQL,
  c: Ctx,
  name: string,
): Promise<{ repository: Repository; created: boolean }> {
  return sql.begin(async (tx) => {
    // Serialises creation per project, so the count below cannot be raced past.
    await tx`SELECT 1 FROM project WHERE id = ${c.projectId} FOR UPDATE`
    const prior = (await tx`
      SELECT * FROM repository WHERE project_id = ${c.projectId} AND name = ${name}`) as Row[]
    if (prior[0] !== undefined) return { repository: toRepository(prior[0]), created: false }
    const count = (await tx`
      SELECT count(*) AS n FROM repository WHERE project_id = ${c.projectId}`) as Row[]
    if (Number(count[0]!["n"]) >= MAX_REPOSITORIES_PER_PROJECT) {
      throw new WarrenError(
        422,
        "too_many_repositories",
        `at most ${MAX_REPOSITORIES_PER_PROJECT} repositories per project`,
      )
    }
    const rows = (await tx`
      INSERT INTO repository (id, project_id, name, created_by)
      VALUES (${Bun.randomUUIDv7()}, ${c.projectId}, ${name}, ${c.actor.id})
      RETURNING *`) as Row[]
    return { repository: toRepository(rows[0]!), created: true }
  })
}

export async function listRepositories(
  sql: SQL,
  projectId: string,
  limit: number,
): Promise<Repository[]> {
  const rows = (await sql`
    SELECT * FROM repository WHERE project_id = ${projectId} ORDER BY name LIMIT ${limit}`) as Row[]
  return rows.map(toRepository)
}

/**
 * Starts an indexing run. If one is already building it is returned instead, which is
 * how an interrupted run resumes; the commit and branch given replace the ones it had,
 * since they describe what is being indexed now.
 */
export async function startSnapshot(
  sql: SQL,
  c: Ctx,
  repositoryId: string,
  input: StartSnapshot,
): Promise<{ snapshot: Snapshot; created: boolean }> {
  return sql.begin(async (tx) => {
    await getRepository(tx, c.projectId, repositoryId, true)
    const building = (await tx`
      UPDATE repo_snapshot
      SET commit_id = COALESCE(${input.commit ?? null}, commit_id),
          branch = COALESCE(${input.branch ?? null}, branch)
      WHERE repository_id = ${repositoryId} AND state = 'building'
      RETURNING *`) as Row[]
    if (building[0] !== undefined) return { snapshot: toSnapshot(building[0]), created: false }
    const rows = (await tx`
      INSERT INTO repo_snapshot (id, repository_id, commit_id, branch, started_by)
      VALUES (${Bun.randomUUIDv7()}, ${repositoryId}, ${input.commit ?? null},
              ${input.branch ?? null}, ${c.actor.id})
      RETURNING *`) as Row[]
    return { snapshot: toSnapshot(rows[0]!), created: true }
  })
}

async function lockedSnapshot(
  tx: SQL,
  c: Ctx,
  repositoryId: string,
  snapshotId: string,
): Promise<Snapshot> {
  await getRepository(tx, c.projectId, repositoryId)
  const rows = (await tx`
    SELECT * FROM repo_snapshot
    WHERE id = ${snapshotId} AND repository_id = ${repositoryId} FOR UPDATE`) as Row[]
  if (rows[0] === undefined) throw new WarrenError(404, "not_found", "snapshot not found")
  return toSnapshot(rows[0])
}

export interface BatchOutcome {
  readonly files: number
  readonly unchanged: number
  /** `unchanged` paths the index does not have. Send them again as `files`. */
  readonly unknown: readonly string[]
}

/**
 * Stores one batch of a building run. Each file's symbols and edges are replaced by the
 * ones sent, so sending a batch again leaves the same rows.
 */
export async function submitBatch(
  sql: SQL,
  c: Ctx,
  repositoryId: string,
  snapshotId: string,
  batch: SnapshotBatch,
): Promise<BatchOutcome> {
  return sql.begin(async (tx) => {
    const snapshot = await lockedSnapshot(tx, c, repositoryId, snapshotId)
    if (snapshot.state !== "building") {
      throw new WarrenError(409, "snapshot_not_building", `the snapshot is ${snapshot.state}`)
    }
    // Lists travel as JSON text and are cast twice: Bun sends a parameter cast straight
    // to jsonb as a JSON string, not as the array it spells.
    const paths = JSON.stringify(batch.files.map((f) => f.path))
    if (batch.files.length > 0) {
      const count = (await tx`
        SELECT (SELECT count(*) FROM repo_file WHERE repository_id = ${repositoryId}) AS stored,
               (SELECT count(*) FROM repo_file
                WHERE repository_id = ${repositoryId}
                  AND path IN (SELECT jsonb_array_elements_text(${paths}::text::jsonb) COLLATE "C")
               ) AS known`) as Row[]
      const after = Number(count[0]!["stored"]) + batch.files.length - Number(count[0]!["known"])
      if (after > MAX_FILES_PER_REPOSITORY) {
        throw new WarrenError(
          422,
          "too_many_files",
          `at most ${MAX_FILES_PER_REPOSITORY} files per repository`,
        )
      }
      const files = JSON.stringify(
        batch.files.map((f) => ({
          path: f.path,
          hash: f.hash,
          bytes: f.bytes,
          language: f.language,
        })),
      )
      // A file counts as changed only when its hash differs from the stored one, so a
      // batch sent twice, or a file sent in full with the same hash, changes no count.
      await tx`
        INSERT INTO repo_file (repository_id, path, content_hash, bytes, language,
                               snapshot_id, added_in, changed_in)
        SELECT ${repositoryId}::uuid, f.path, f.hash, f.bytes, f.language,
               ${snapshotId}::uuid, ${snapshotId}::uuid, ${snapshotId}::uuid
        FROM jsonb_to_recordset(${files}::text::jsonb)
          AS f(path text COLLATE "C", hash text, bytes bigint, language text)
        ON CONFLICT (repository_id, path) DO UPDATE SET
          changed_in = CASE WHEN repo_file.content_hash <> EXCLUDED.content_hash
                            THEN EXCLUDED.changed_in ELSE repo_file.changed_in END,
          indexed_at = CASE WHEN repo_file.content_hash <> EXCLUDED.content_hash
                            THEN now() ELSE repo_file.indexed_at END,
          content_hash = EXCLUDED.content_hash, bytes = EXCLUDED.bytes,
          language = EXCLUDED.language, snapshot_id = EXCLUDED.snapshot_id`
      await tx`
        DELETE FROM repo_symbol WHERE repository_id = ${repositoryId}
          AND path IN (SELECT jsonb_array_elements_text(${paths}::text::jsonb) COLLATE "C")`
      await tx`
        DELETE FROM repo_edge WHERE repository_id = ${repositoryId}
          AND path IN (SELECT jsonb_array_elements_text(${paths}::text::jsonb) COLLATE "C")`
      const symbols = JSON.stringify(
        batch.files.flatMap((f) =>
          f.symbols.map((s, ordinal) => ({
            path: f.path,
            ordinal,
            name: s.name,
            kind: s.kind,
            exported: s.exported,
            start_line: s.startLine,
            end_line: s.endLine,
            signature_hash: s.signatureHash ?? null,
          })),
        ),
      )
      await tx`
        INSERT INTO repo_symbol (repository_id, path, ordinal, name, kind, exported,
                                 start_line, end_line, signature_hash)
        SELECT ${repositoryId}::uuid, s.path, s.ordinal, s.name, s.kind, s.exported,
               s.start_line, s.end_line, s.signature_hash
        FROM jsonb_to_recordset(${symbols}::text::jsonb)
          AS s(path text COLLATE "C", ordinal integer, name text, kind text, exported boolean,
               start_line integer, end_line integer, signature_hash text)`
      const edges = JSON.stringify(
        batch.files.flatMap((f) =>
          f.edges.map((e, ordinal) => ({
            path: f.path,
            ordinal,
            specifier: e.specifier,
            kind: e.kind,
            to_path: e.toPath ?? null,
          })),
        ),
      )
      await tx`
        INSERT INTO repo_edge (repository_id, path, ordinal, specifier, kind, to_path)
        SELECT ${repositoryId}::uuid, e.path, e.ordinal, e.specifier, e.kind, e.to_path
        FROM jsonb_to_recordset(${edges}::text::jsonb)
          AS e(path text COLLATE "C", ordinal integer, specifier text, kind text,
               to_path text COLLATE "C")`
    }
    let unknown: string[] = []
    if (batch.unchanged.length > 0) {
      const seen = (await tx`
        UPDATE repo_file SET snapshot_id = ${snapshotId}
        WHERE repository_id = ${repositoryId}
          AND path IN (SELECT jsonb_array_elements_text(${JSON.stringify(batch.unchanged)}::text::jsonb)
                       COLLATE "C")
        RETURNING path`) as Row[]
      const found = new Set(seen.map((r) => String(r["path"])))
      unknown = [...new Set(batch.unchanged)].filter((p) => !found.has(p)).sort()
    }
    return {
      files: batch.files.length,
      unchanged: batch.unchanged.length,
      unknown,
    }
  })
}

/**
 * Ends a run: removes the files it did not see (deleted files, and the old side of a
 * rename), stores the counts and records one event. Completing again changes nothing.
 */
export async function completeSnapshot(
  sql: SQL,
  c: Ctx,
  repositoryId: string,
  snapshotId: string,
): Promise<{ snapshot: Snapshot; changed: boolean }> {
  return sql.begin(async (tx) => {
    const snapshot = await lockedSnapshot(tx, c, repositoryId, snapshotId)
    if (snapshot.state === "complete") return { snapshot, changed: false }
    if (snapshot.state !== "building") {
      throw new WarrenError(409, "snapshot_not_building", `the snapshot is ${snapshot.state}`)
    }
    const removed = (await tx`
      WITH gone AS (
        DELETE FROM repo_file
        WHERE repository_id = ${repositoryId} AND snapshot_id <> ${snapshotId} RETURNING 1)
      SELECT count(*) AS n FROM gone`) as Row[]
    const counted = (await tx`
      SELECT
        count(*) AS files,
        count(*) FILTER (WHERE added_in = ${snapshotId}) AS added,
        count(*) FILTER (WHERE changed_in = ${snapshotId} AND added_in <> ${snapshotId}) AS changed,
        count(*) FILTER (WHERE changed_in <> ${snapshotId}) AS unchanged,
        (SELECT count(*) FROM repo_symbol WHERE repository_id = ${repositoryId}) AS symbols,
        (SELECT count(*) FROM repo_edge WHERE repository_id = ${repositoryId}) AS edges
      FROM repo_file WHERE repository_id = ${repositoryId}`) as Row[]
    const n = counted[0]!
    const rows = (await tx`
      UPDATE repo_snapshot SET state = 'complete', finished_at = now(),
        files_total = ${Number(n["files"])}, symbols_total = ${Number(n["symbols"])},
        edges_total = ${Number(n["edges"])}, files_added = ${Number(n["added"])},
        files_changed = ${Number(n["changed"])}, files_removed = ${Number(removed[0]!["n"])},
        files_unchanged = ${Number(n["unchanged"])}
      WHERE id = ${snapshotId} RETURNING *`) as Row[]
    const done = toSnapshot(rows[0]!)
    await appendEvent(
      tx,
      buildEnvelope(
        {
          type: "warren.repository.indexed",
          schemaVersion: 1,
          payload: {
            repositoryId,
            snapshotId,
            commit: done.commit,
            files: {
              added: done.counts!.added,
              changed: done.counts!.changed,
              removed: done.counts!.removed,
              unchanged: done.counts!.unchanged,
            },
          },
        },
        {
          projectId: c.projectId,
          actor: c.actor,
          correlationId: c.correlationId,
        },
      ),
    )
    return { snapshot: done, changed: true }
  })
}

/** Gives up a building run. Nothing is deleted; the next run decides what is gone. */
export async function abandonSnapshot(
  sql: SQL,
  c: Ctx,
  repositoryId: string,
  snapshotId: string,
): Promise<Snapshot> {
  return sql.begin(async (tx) => {
    const snapshot = await lockedSnapshot(tx, c, repositoryId, snapshotId)
    if (snapshot.state === "abandoned") return snapshot
    if (snapshot.state !== "building") {
      throw new WarrenError(409, "snapshot_not_building", `the snapshot is ${snapshot.state}`)
    }
    const rows = (await tx`
      UPDATE repo_snapshot SET state = 'abandoned', finished_at = now()
      WHERE id = ${snapshotId} RETURNING *`) as Row[]
    return toSnapshot(rows[0]!)
  })
}

export interface RepositoryStatus {
  readonly repository: Repository
  /** The last run that finished: what the index reflects, apart from a run in progress. */
  readonly lastComplete: Snapshot | null
  /** A run in progress. While there is one, some files are newer than `lastComplete`. */
  readonly building: Snapshot | null
}

export async function repositoryStatus(
  sql: SQL,
  projectId: string,
  repositoryId: string,
): Promise<RepositoryStatus> {
  const repository = await getRepository(sql, projectId, repositoryId)
  const last = (await sql`
    SELECT * FROM repo_snapshot WHERE repository_id = ${repositoryId} AND state = 'complete'
    ORDER BY finished_at DESC, id DESC LIMIT 1`) as Row[]
  const building = (await sql`
    SELECT * FROM repo_snapshot WHERE repository_id = ${repositoryId} AND state = 'building'`) as Row[]
  return {
    repository,
    lastComplete: last[0] === undefined ? null : toSnapshot(last[0]),
    building: building[0] === undefined ? null : toSnapshot(building[0]),
  }
}

/**
 * Files in path order, after the cursor, optionally below a prefix and with `contains`
 * somewhere in the path. `contains` ignores case and is text, not a pattern.
 */
export async function listFiles(
  sql: SQL,
  repositoryId: string,
  filter: { prefix?: string; contains?: string; after?: string; limit: number },
): Promise<{ files: IndexedFile[]; next: string | null }> {
  const pattern = filter.prefix === undefined ? null : `${escapeLike(filter.prefix)}%`
  const inside = filter.contains === undefined ? null : `%${escapeLike(filter.contains)}%`
  const rows = (await sql`
    SELECT path, content_hash, bytes, language, indexed_at FROM repo_file
    WHERE repository_id = ${repositoryId}
      AND (${filter.after ?? null}::text IS NULL OR path > ${filter.after ?? null})
      AND (${pattern}::text IS NULL OR path LIKE ${pattern} ESCAPE '\\')
      AND (${inside}::text IS NULL OR path ILIKE ${inside} ESCAPE '\\')
    ORDER BY path LIMIT ${filter.limit + 1}`) as Row[]
  const files = rows.slice(0, filter.limit).map(toFile)
  return {
    files,
    next: rows.length > filter.limit ? files[files.length - 1]!.path : null,
  }
}

/**
 * Symbols whose name contains the text, ignoring case: the exact name first, then the
 * same name in another case, then names that start with it, then the rest.
 */
export async function searchSymbols(
  sql: SQL,
  repositoryId: string,
  filter: {
    name: string
    kind?: SymbolKind
    exported?: boolean
    limit: number
  },
): Promise<IndexedSymbol[]> {
  const lowered = filter.name.toLowerCase()
  const escaped = escapeLike(lowered)
  const rows = (await sql`
    SELECT path, name, kind, exported, start_line, end_line, signature_hash
    FROM repo_symbol
    WHERE repository_id = ${repositoryId}
      AND lower(name) LIKE ${`%${escaped}%`} ESCAPE '\\'
      AND (${filter.kind ?? null}::text IS NULL OR kind = ${filter.kind ?? null})
      AND (${filter.exported ?? null}::boolean IS NULL OR exported = ${filter.exported ?? null})
    ORDER BY
      CASE WHEN name = ${filter.name} THEN 0
           WHEN lower(name) = ${lowered} THEN 1
           WHEN lower(name) LIKE ${`${escaped}%`} ESCAPE '\\' THEN 2
           ELSE 3 END,
      lower(name) COLLATE "C", name COLLATE "C", path, start_line, ordinal
    LIMIT ${filter.limit}`) as Row[]
  return rows.map(toSymbol)
}

/** The file's symbols in line order. 404 when the index has no such file. */
export async function fileOutline(
  sql: SQL,
  repositoryId: string,
  path: string,
): Promise<{ file: IndexedFile; symbols: IndexedSymbol[] }> {
  const file = await indexedFile(sql, repositoryId, path)
  const rows = (await sql`
    SELECT path, name, kind, exported, start_line, end_line, signature_hash FROM repo_symbol
    WHERE repository_id = ${repositoryId} AND path = ${path}
    ORDER BY start_line, ordinal`) as Row[]
  return { file, symbols: rows.map(toSymbol) }
}

async function indexedFile(sql: SQL, repositoryId: string, path: string): Promise<IndexedFile> {
  const rows = (await sql`
    SELECT path, content_hash, bytes, language, indexed_at FROM repo_file
    WHERE repository_id = ${repositoryId} AND path = ${path}`) as Row[]
  if (rows[0] === undefined) throw new WarrenError(404, "not_found", "file is not in the index")
  return toFile(rows[0])
}

/** What the file imports, in the order written. 404 when the index has no such file. */
export async function fileDependencies(
  sql: SQL,
  repositoryId: string,
  path: string,
): Promise<IndexedEdge[]> {
  await indexedFile(sql, repositoryId, path)
  const rows = (await sql`
    SELECT path, specifier, kind, to_path FROM repo_edge
    WHERE repository_id = ${repositoryId} AND path = ${path} ORDER BY ordinal`) as Row[]
  return rows.map(toEdge)
}

/** Imports that resolve to the file, by importing path. */
export async function fileDependents(
  sql: SQL,
  repositoryId: string,
  path: string,
  limit: number,
): Promise<{ edges: IndexedEdge[]; truncated: boolean }> {
  const rows = (await sql`
    SELECT path, specifier, kind, to_path FROM repo_edge
    WHERE repository_id = ${repositoryId} AND to_path = ${path}
    ORDER BY path, ordinal LIMIT ${limit + 1}`) as Row[]
  return {
    edges: rows.slice(0, limit).map(toEdge),
    truncated: rows.length > limit,
  }
}

/**
 * Files that import the file, directly or through others, each with its shortest
 * distance. The walk stops at `depth`, which is also what keeps an import cycle finite.
 */
export async function fileImpact(
  sql: SQL,
  repositoryId: string,
  path: string,
  depth: number,
  limit: number,
): Promise<{
  files: { path: string; distance: number }[]
  truncated: boolean
}> {
  const rows = (await sql`
    WITH RECURSIVE walk (path, distance) AS (
      SELECT ${path}::text COLLATE "C", 0
      UNION
      SELECT e.path, w.distance + 1
      FROM walk w
      JOIN repo_edge e ON e.repository_id = ${repositoryId} AND e.to_path = w.path
      WHERE w.distance < ${depth}
    )
    SELECT path, min(distance) AS distance FROM walk
    WHERE path <> ${path}
    GROUP BY path ORDER BY min(distance), path LIMIT ${limit + 1}`) as Row[]
  return {
    files: rows.slice(0, limit).map((r) => ({
      path: String(r["path"]),
      distance: Number(r["distance"]),
    })),
    truncated: rows.length > limit,
  }
}

export interface DuplicateGroup {
  readonly name: string
  readonly signatureHash: string
  readonly fileCount: number
  /** The first paths, in order; `fileCount` says how many there are. */
  readonly paths: readonly string[]
}

/** Exported symbols with one name and one signature hash declared in more than one file. */
export async function duplicateCandidates(
  sql: SQL,
  repositoryId: string,
  limit: number,
): Promise<DuplicateGroup[]> {
  const rows = (await sql`
    SELECT name, signature_hash, count(DISTINCT path) AS file_count,
           (array_agg(DISTINCT path))[1:${MAX_DUPLICATE_PATHS}] AS paths
    FROM repo_symbol
    WHERE repository_id = ${repositoryId} AND exported AND signature_hash IS NOT NULL
    GROUP BY name, signature_hash
    HAVING count(DISTINCT path) > 1
    ORDER BY count(DISTINCT path) DESC, name COLLATE "C", signature_hash
    LIMIT ${limit}`) as Row[]
  return rows.map((r) => ({
    name: String(r["name"]),
    signatureHash: String(r["signature_hash"]),
    fileCount: Number(r["file_count"]),
    paths: r["paths"] as string[],
  }))
}
