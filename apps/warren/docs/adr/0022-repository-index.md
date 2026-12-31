# ADR 0022 — A repository index in Warren's PostgreSQL, written by indexers only

- **Status**: Accepted
- **Date**: 2026-12-29

## Problem

An agent that needs to know where a function is, or what depends on a file, reads
files until it finds out, and pays for every line in model tokens. The answers are
facts a program can extract once and a query can return. Warren had nowhere to keep
them. Whatever keeps them will be trusted by other agents, so who may write to it
matters as much as what it holds.

## Alternatives

1. A graph database for the import graph. Good at deep traversals. It is a second
   store to run, back up and keep consistent with projects, roles and events that live
   in PostgreSQL.
2. A vector store, with an embedding per file or symbol, for search by meaning. It
   needs a model to build and to query, stores a derivative of the file contents, and
   its answers cannot be checked against anything.
3. No store: run a compute task against the working tree for every question. Always
   fresh, but each question costs a scan, and it only works where a worker has the
   repository mounted.
4. Tables in Warren's PostgreSQL, written through HTTP by an indexer.

## Decision

Option 4. A `repository` module (`src/repository/`), five tables, and routes under
`/v1/projects/:id/repositories`. The contract is in [repository.md](../repository.md).

- **PostgreSQL, not a new store.** The questions asked are lookups by name, by path
  and a walk of a few steps over import edges. An index on a lower-cased name and a
  recursive query with a depth limit answer them. The index then shares the project
  scoping, the backup and the transactions of everything else, and completing a run and
  appending its event commit together (ADR 0003).
- **No file contents.** The index holds paths, SHA-256 hashes, sizes, languages,
  symbol names with their lines, and import specifiers. Source text can hold secrets
  and proprietary code; everything stored here can be read by every member, by event
  consumers and from backups. A body that carries a field the contract does not name is
  refused, and so is one containing text shaped like a credential (ADR 0015). A
  signature is sent as a hash for the same reason.
- **Agents cannot write.** An agent reads text it does not control: a file, a web
  page, another agent's message. If it could write to the index, text it read could
  make it record a symbol or an edge that does not exist, and every later agent would
  act on it. Writers are owners and members whose actor is a human, a service or a
  worker. The check is on the actor's kind, so giving an agent the owner role does not
  lift it. Reading with an agent's execution credential is not part of this decision;
  such a credential reaches no repository route (ADR 0015).
- **Runs do not delete until they complete.** A batch adds files and replaces a
  file's own symbols and edges. Files a run did not see are deleted in the transaction
  that completes it. A run that dies leaves the previous files in place and is resumed
  by starting again: at most one snapshot per repository is `building`, enforced by a
  partial unique index.
- **The index is the current state per file**, not a copy per snapshot. Keeping one
  copy keeps storage proportional to the repository, and a batch stays idempotent
  because it replaces by path.
- **Name search and the import graph only.** Search is by symbol name: exact, then
  prefix, then substring. There is no semantic (embedding) search. This is a stated
  limit, not an omission to fix quietly: it would bring a model, a store of content
  derivatives and unverifiable answers, and needs its own decision.
- **No extension.** `pg_trgm` would make substring search indexed. Creating an
  extension needs a privilege on the database that Warren's migrations have never
  required: they run as the application's role and so far only create tables, indexes
  and one row. The development compose file happens to use a superuser; a managed or
  hardened PostgreSQL may not allow it, and it would be a new operational requirement.
  So the migration uses plain B-tree indexes: `(repository_id, lower(name)
text_pattern_ops)` serves exact and prefix search. A substring search reads the
  symbols of one repository; it is bounded by `limit` on what it returns, not on what
  it reads.
- **Everything is bounded and scoped.** Batches, lists per file, strings, files per
  repository and repositories per project have limits. Every query filters by a
  repository that was first looked up inside the caller's project, so another
  project's repository id is not found.

### The indexer (added with it)

The indexer lives in `apps/warren-compute`, not in Warren: it reads files and loads the
TypeScript compiler, and Warren's process must do neither.

- **TypeScript's own parser, not tree-sitter.** Only TypeScript and JavaScript are
  indexed now, the parser is already a dependency of the repository, and it needs no
  native build. tree-sitter would add a grammar per language and a native or WASM
  module for no language we index today. It is the likely choice when a second language
  is needed.
- **Parse only, no type checker.** One file at a time, with no program: fast, and it
  cannot be made to load other files. The price is that imports are resolved by the
  indexer's own rules (relative paths, the repository's packages, and the `paths` and
  `baseUrl` of the nearest `tsconfig.json`, without following `extends`), and that a
  symbol's type is unknown.
- **Changes are found by hash.** Listing and hashing go through the compute contract
  (ADR 0021), so a native backend can do them; parsing stays in TypeScript.

## Trade-offs

- After an interrupted run the index mixes newer facts for the files that were sent
  with the previous facts for the rest. A reader sees a `building` snapshot in the
  status and must judge.
- A run that completes without sending anything empties the index. The protocol
  cannot tell an empty repository from an indexer that failed to list it.
- Substring search and the duplicate query scan one repository's symbols. Not
  measured; at the limit of 200 000 files this may be slow.
- Impact stops at depth 6 and at 500 rows. Deeper questions need several calls.
- Path order is bytewise (`COLLATE "C"`), which is stable across databases and is not
  the order a person would choose.
- Snapshot rows accumulate, one per run.

## Not covered

- **Only what an indexer sends is known.** Warren does not read repositories and does
  not verify that a symbol, a line or an import is real. A wrong indexer produces a
  wrong index.
- **No cross-repository edges.** An import that leaves the repository has no target.
- **Freshness is the reader's judgement.** The status route gives the last complete
  snapshot's commit, time and counts and whether a run is in progress. Nothing says
  the working tree has moved on.
- Call graphs, type information, references to a symbol, and any language-specific
  meaning beyond what the nine symbol kinds and four edge kinds express.
- Agents reading the index with a per-lease credential: a later decision.

## Security

- Writes need a write role and a non-agent actor; reads need membership. A caller
  outside the project is refused before any repository is looked up.
- The stored strings are names and paths chosen by whoever wrote the code being
  indexed. They are data: a reader, an agent above all, must not treat a symbol name
  or a path as an instruction. Control characters are refused so that a stored name
  cannot span lines in a log or a prompt.
- User text used in `LIKE` has `%`, `_` and `\` escaped.
- Paths are checked to be relative and free of `.` and `..` segments. Warren never
  opens them; the check keeps a later consumer from being handed a path that leaves the
  repository.

## Migration

`0013_repository_index.sql` adds five tables and their indexes. Additive; nothing
existing changes. One event type is added, `warren.repository.indexed`.
