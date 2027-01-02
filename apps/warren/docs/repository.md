# Repository index

What Warren knows about a codebase: which files it has, what each declares and what
each imports. It lets an agent ask "where is `createApp`?" or "what breaks if I change
this file?" and get an answer from a query, without reading files with model tokens.

## Status

Implemented: storage, the ingest protocol, the read routes below, and an indexer for
TypeScript and JavaScript ([The indexer](#the-indexer)). Agents read it through the tools of the LangGraph adapter when the operator
allows it (ADR 0023). Not implemented: search by meaning, edges between repositories,
languages other than TypeScript and JavaScript.

**No file contents are stored.** The index holds paths, content hashes, sizes,
languages, symbol names with their lines, and import relationships. A request carrying
anything else is refused.

## What is stored

| Thing      | Fields                                                                                    |
| ---------- | ----------------------------------------------------------------------------------------- |
| Repository | A name, unique in its project. A project may have up to 100                               |
| Snapshot   | One indexing run: `building`, `complete` or `abandoned`; `commit`, `branch`; counts       |
| File       | `path`, `hash` (SHA-256, hex), `bytes`, `language`, when it was indexed                   |
| Symbol     | `name`, `kind`, `exported`, `startLine`, `endLine`, optional `signatureHash`              |
| Edge       | `specifier` as written, `kind`, and `toPath` when it resolves to a file of the repository |

Symbol kinds: `function`, `class`, `interface`, `type`, `enum`, `variable`,
`namespace`, `method`, `property`. Edge kinds: `import`, `reexport`, `dynamic`, `type`.

Every path is relative to the repository root, with forward slashes and no `.` or `..`
segment. `signatureHash` is a hash the indexer computes over a declaration's shape; the
declaration's text is never sent.

The index holds the **current state of each file**, not a history. A snapshot records
that a run happened and what it changed.

## Writing: the ingest protocol

Writers are owners and members of the project whose actor is a `human`, `service` or
`worker`. An `agent` is refused whatever its role (ADR 0022).

```
POST /v1/projects/:id/repositories                       { "name": "bunnyts" }
POST /v1/projects/:id/repositories/:rid/snapshots        { "commit": "493eb82", "branch": "main" }
POST /v1/projects/:id/repositories/:rid/snapshots/:sid/batch
{ "files": [ { "path": "src/app.ts", "hash": "<64 hex>", "bytes": 1840, "language": "typescript",
               "symbols": [ { "name": "createApp", "kind": "function", "exported": true,
                              "startLine": 12, "endLine": 40, "signatureHash": "<64 hex>" } ],
               "edges":   [ { "specifier": "./shared.ts", "kind": "import", "toPath": "src/shared.ts" },
                            { "specifier": "zod", "kind": "import" } ] } ],
  "unchanged": [ "src/shared.ts" ] }
POST /v1/projects/:id/repositories/:rid/snapshots/:sid/complete
POST /v1/projects/:id/repositories/:rid/snapshots/:sid/abandon
```

An indexing run:

1. **Create the repository.** Repeating the name returns the one that exists (`200`
   instead of `201`).
2. **Start a snapshot.** If one is already `building` for the repository, it is
   returned (`200`) with its `commit` and `branch` replaced by the ones given. This is
   how an interrupted run resumes. There is never more than one building snapshot per
   repository.
3. **List what is stored** (`GET .../files`) and compare hashes to decide what changed.
4. **Send batches.** `files` are stored in full: the file's previous symbols and edges
   are replaced by the ones sent. `unchanged` paths are only marked as seen. The answer
   is `{ "accepted": { "files", "unchanged", "unknown" } }`; `unknown` lists `unchanged`
   paths the index does not have, which must be sent again as `files`.
5. **Complete.** In one transaction: files this snapshot did not see are deleted with
   their symbols and edges, the counts are stored, the snapshot becomes `complete`, and
   one `warren.repository.indexed` event is appended.

Rules:

- A batch is all or nothing, and sending it again leaves the same state.
- A batch to a snapshot that is not `building` is refused with `409
snapshot_not_building`.
- Completing a complete snapshot returns it and changes nothing. Abandoning an
  abandoned one likewise.
- **Nothing is deleted before completion.** A run that dies, or is abandoned, leaves
  every file of the previous index in place. Files it did send are already updated, so
  after an interrupted run the index is a mix: newer facts for the files that were
  sent, the previous facts for the rest, and files deleted on disk still listed. The
  status route shows this as a `building` snapshot next to the last complete one.
- A deleted file, and the old path of a renamed one, disappear when the next run
  completes without having seen them. A run that completes having sent nothing
  therefore empties the repository's index.
- Counts are relative to the index as the run found it. A file is `changed` when its
  stored hash differs from the one sent, `added` when it was not stored, `unchanged`
  otherwise, including a file sent in full with the hash it already had.

Limits, each refused with `422` (`413` for the body size):

| What                         | Limit                         |
| ---------------------------- | ----------------------------- |
| Request body                 | 256 KiB                       |
| Files in a batch             | 200                           |
| `unchanged` paths in a batch | 2000                          |
| Symbols per file             | 2000                          |
| Edges per file               | 500                           |
| Path                         | 1024 characters               |
| Symbol name                  | 200 characters, one line      |
| Import specifier             | 500 characters, one line      |
| Branch                       | 200 characters, one line      |
| Commit                       | 7 to 64 hex digits            |
| Language                     | 32 characters, lower case     |
| Files per repository         | 200 000 (`too_many_files`)    |
| Repositories per project     | 100 (`too_many_repositories`) |

A body containing text shaped like a credential is refused (`422 secret_detected`) and
nothing in it is stored.

## The indexer

`apps/warren-compute/src/index` fills the index. It runs where the repository is, as a
command, and talks to Warren over the routes above.

```sh
WARREN_URL=http://127.0.0.1:2999 WARREN_TOKEN=wrn_... WARREN_PROJECT_ID=<uuid> \
WARREN_INDEX_NAME=bunnyts WARREN_INDEX_ROOT=/srv/repos/bunnyts \
bun run --cwd apps/warren-compute index        # add --full to send every file again
```

The same run can be a task: a compute worker started with `WARREN_URL` registers the
label `repository-index` and runs tasks of kind `repository.index`, whose input is
`{ "root": "/srv/repos/bunnyts", "name": "bunnyts" }` (optionally `full` and `exclude`).
The root must be inside the worker's `WARREN_COMPUTE_ROOTS`, the worker must be a member
of the project, and the task's result is the report. A task an agent creates waits for
a human, like any other (ADR 0017).

`WARREN_INDEX_EXCLUDE` takes globs separated by commas. `WARREN_COMPUTE_NATIVE` names a
native compute program to hash with ([compute](compute.md)). The command prints a
report as JSON: how many files were listed, skipped, sent, read by the parser, and what
Warren stored.

One run:

1. **List** the files with `filesystem.scan`. In a git work tree `.gitignore` is
   honoured.
2. **Leave out** binary files and files whose name suggests credentials: `.env*`,
   `*.pem`, `*.key`, key stores, `id_rsa` and its relatives, `.npmrc`, `.netrc`,
   `.pgpass`, and `credentials` or `secrets` data files. Such a file is not opened,
   hashed or listed in the index.
3. **Hash** the rest with `content.hash` and compare with the hashes Warren holds.
4. **Read** only the files whose hash differs. TypeScript and JavaScript files up to
   2 MiB go through the TypeScript compiler's parser (nothing is type-checked or run),
   which yields top-level declarations, public class members, and every import,
   re-export, `import()` and `require()`. Other files are stored with path, hash, size
   and language only.
5. **Resolve** each import to a file of the repository: relative paths (with or without
   extension, `.js` written for `.ts`, a directory's `index`), and packages declared by
   a `package.json` in the repository, through `exports`, `module` or `main`. Anything
   else, such as an npm dependency, is stored without `toPath`.
6. **Send** batches under the body limit, then complete.

What makes it incremental:

- **Only the hash decides.** Timestamps are not consulted. A second run over an
  unchanged tree reads no file and sends one small batch.
- **Imports that changed without their file changing.** When a file appears or goes
  away, an unchanged file's import may resolve differently. In that case, and only
  then, the unchanged source files are read again and the ones whose imports now lead
  elsewhere are sent. When a `package.json` changes, every source file that imports a
  package is sent again, because the old `exports` are no longer known.
- **A run that stops** stays `building`. The next run continues it: files already
  stored match by hash and are only marked as seen. Corrections to imports are worked
  out against the files the index held before the interrupted run began.
- **A renamed file** is a new path with a known hash and a path no longer seen. Its
  declarations are read again; the old path is removed at completion.

Things to know:

- A `signatureHash` is the SHA-256 of a declaration printed without comments and with
  uniform layout. Two declarations with the same name and the same text after that are
  duplicate candidates; a renamed parameter makes them differ.
- Symbol names and import specifiers that look like a credential make the indexer store
  that file without symbols or imports, and count it as `withheld`. Otherwise Warren
  would refuse the whole batch.
- Path aliases come from the nearest `tsconfig.json` or `jsconfig.json` above the
  importing file (`paths`, `baseUrl`). `extends` is not followed, so aliases inherited
  from another config are not resolved, and neither are configs under another name
  such as `tsconfig.app.json`.
- Declarations inside functions, namespaces and object literals are not listed.
- Nothing watches the file system. Run the command again after changes; a run with
  nothing to do takes well under a second on this repository.

Measured once on this repository (1268 files, 775 parsed, one laptop, PostgreSQL in a
container on the same machine): a first run took about 3 s, and a second run with no
changes about 0.6 s. These are single readings, not a benchmark.

## Reading

Any member of the project, readers and agents included. Every list has a `limit`
(default 100, maximum 500) and a fixed order.

| Route                                                             | Answer                                                                                                                                                                      |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET .../repositories`                                            | The project's repositories, by name                                                                                                                                         |
| `GET .../repositories/:rid`                                       | `{ repository, lastComplete, building }`: the last finished snapshot and the one in progress, if any                                                                        |
| `GET .../repositories/:rid/files?prefix=&contains=&after=&limit=` | `{ files, next }` in path order. Pass `next` as `after` for the following page; `null` means the end. `contains` keeps paths with that text anywhere in them, ignoring case |
| `GET .../repositories/:rid/symbols?q=&kind=&exported=`            | Symbols whose name contains `q`, ignoring case                                                                                                                              |
| `GET .../repositories/:rid/outline?path=`                         | `{ file, symbols }`: the file's hash and when it was indexed, and its symbols in line order                                                                                 |
| `GET .../repositories/:rid/dependencies?path=`                    | `{ edges }`: what the file imports, in the order written                                                                                                                    |
| `GET .../repositories/:rid/dependents?path=&limit=`               | `{ edges, truncated }`: imports that resolve to the file, by importing path                                                                                                 |
| `GET .../repositories/:rid/impact?path=&depth=&limit=`            | `{ depth, files, truncated }`: files that import it directly or through others, each with its `distance`                                                                    |
| `GET .../repositories/:rid/duplicates?limit=`                     | `{ duplicates }`: groups of exported symbols in different files with the same name and `signatureHash`                                                                      |

- **Symbol search** orders results: the exact name, then the same name in another
  case, then names starting with `q`, then names containing it; within each, by name,
  path and line. `%`, `_` and `\` in `q` are ordinary characters. `kind` is one symbol
  kind; `exported` is `true` or `false`.
- **Paths** are compared byte by byte, so order is the same on every database.
  `prefix` is a plain prefix and `contains` plain text of at most 200 characters:
  neither is a pattern.
- **Outline and dependencies** answer `404` when the index has no such file.
  **Dependents and impact** answer an empty list: a file can be imported without being
  indexed.
- **Impact** follows edges of every kind backwards. `depth` defaults to 3 and is at
  most 6; a larger value is lowered to 6. `distance` is the shortest one. Import cycles
  are followed once and the file itself is left out. `truncated` is true when `limit`
  cut the list; nearer files come first.
- **Duplicates** are candidates, not findings: two declarations with one name and one
  signature may be unrelated. Up to 20 paths are listed per group; `fileCount` is the
  real number. Symbols without a `signatureHash` are never grouped.

### Freshness

Nothing tells a reader that the code changed after it was indexed. `lastComplete`
carries the commit, when the run finished and its counts; compare the commit with the
one you are working on. While `building` is set, some files are already newer than
`lastComplete`. An outline also carries the file's hash, which can be compared with the
file on disk.

## Access

| Caller                                      | Read                                                                             | Write |
| ------------------------------------------- | -------------------------------------------------------------------------------- | ----- |
| Owner or member: human, service, worker     | yes                                                                              | yes   |
| Owner or member: agent                      | yes                                                                              | no    |
| Reader                                      | yes                                                                              | no    |
| Not a member                                | `403`                                                                            | `403` |
| Execution credential (the token of a lease) | only with `WARREN_EXECUTION_REPOSITORY_READ=true`, in its own project (ADR 0023) | no    |

A repository id that belongs to another project is `404`, as is a snapshot id that
belongs to another repository.

## Event

`warren.repository.indexed`, appended when a snapshot completes, once:

```json
{
  "repositoryId": "<uuid>",
  "snapshotId": "<uuid>",
  "commit": "493eb82",
  "files": { "added": 3, "changed": 1, "removed": 2, "unchanged": 240 }
}
```

Creating a repository, starting a snapshot, sending a batch and abandoning append no
event: they change nothing a reader of the index can rely on.

## Limits of what it knows

- Only what an indexer sent. Warren does not read the repository and cannot check that
  a symbol or an import exists.
- Names and imports only. There is no search by meaning, no call graph, no types.
- An import that leaves the repository has no `toPath`, so nothing connects two
  repositories.
- Snapshot rows are kept; nothing prunes them.
