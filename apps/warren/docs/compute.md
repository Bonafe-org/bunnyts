# Compute

Deterministic work that needs no model: run by a worker, behind one contract, by
whichever backend is available. Design and limits are in
[ADR 0021](adr/0021-compute-backends.md). The worker is
[`apps/warren-compute`](../../warren-compute/README.md); Warren runs without it.

## Status

| Part                                                         | State                                                                                                                                                                    |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Contract, capability discovery through labels                | Implemented, tested                                                                                                                                                      |
| TypeScript backend                                           | Implemented, tested                                                                                                                                                      |
| Native backend runner (process per request)                  | Implemented, tested against a stand-in                                                                                                                                   |
| Blood backend (`apps/warren-compute/blood`)                  | `content.hash`. Same output as TypeScript in tests                                                                                                                       |
| Capabilities                                                 | `content.hash`, `filesystem.scan`, `code.search`, `repository.diff`. The last three in TypeScript only                                                                   |
| Performance comparison between backends                      | `content.hash` only: TypeScript is faster, since it reads several files at once ([E9](experiments/E9-compute-backends.md), [E11](experiments/E11-native-integration.md)) |
| OS-level limits on a native program (files, network, memory) | None. Use a container                                                                                                                                                    |

## Asking for work

Create a task whose kind is `compute.<capability>`, requiring the matching label:

```json
{
  "kind": "compute.content.hash",
  "requiredLabels": ["compute:content.hash"],
  "input": {
    "schemaVersion": 1,
    "capability": "content.hash",
    "input": { "root": "/srv/repos/app", "paths": ["src/main.ts"] },
    "deadlineMs": 30000,
    "limits": { "maxOutputBytes": 65536, "maxResults": 1000 }
  }
}
```

`deadlineMs` (default 30 000, at most 600 000) and `limits` are optional. A task created
by an agent waits for a person like any other ([ADR 0017](adr/0017-approval-of-proposed-tasks.md)).

`GET /v1/projects/:id/workers` shows what is available: a worker lists one label per
capability, such as `compute:content.hash`, and one label per backend such as `compute-backend:typescript`.
To insist on a backend, add its label to `requiredLabels`.

## The result

```json
{
  "schemaVersion": 1,
  "capability": "content.hash",
  "output": {
    "algorithm": "sha256",
    "files": [{ "path": "src/main.ts", "sha256": "…", "bytes": 1842 }]
  },
  "truncated": false,
  "provenance": { "backend": "typescript", "backendVersion": "1.5.0", "durationMs": 3 }
}
```

- `truncated: true` means a limit cut the output short. Ask again for less.
- `provenance.fallback`, when present, names a backend that was tried first and failed,
  with the error code. The output still comes from a backend that passed every check.

## Errors

A failed task's `error` starts with one of these codes.

| Code                 | Meaning                                                | Tried again |
| -------------------- | ------------------------------------------------------ | ----------- |
| `invalid_input`      | The request, a root or a path was refused              | No          |
| `unsupported`        | No available backend offers the capability             | No          |
| `deadline_exceeded`  | No result within `deadlineMs`; the backend was stopped | No          |
| `resource_exhausted` | The output was larger than `maxOutputBytes`            | No          |
| `backend_failed`     | The backend crashed or answered outside the contract   | Yes         |
| `cancelled`          | The task was cancelled; reported as a cancelled task   | No          |

## Capabilities

### `content.hash`

SHA-256 of files below a root.

- Input: `root` (absolute, inside a directory the worker was started with) and `paths`
  (1 to 10 000, relative to the root, forward slashes, no `.` or `..` segment).
- Output: for each path either `sha256` and `bytes`, or `error`: `not_found` or
  `not_a_file`. Order follows the request. At most `maxResults` paths are answered.
- The TypeScript backend has up to 16 files open at once. A file of up to 256 KiB is
  read in one piece and a larger one is streamed, so hashing holds at most 4 MiB of
  file contents whatever the files' sizes.

### `filesystem.scan`

The files below a root, a page at a time. No file contents.

- Input: `root`; optional `prefix` (a directory relative to the root), `exclude` (at
  most 64 globs of at most 256 characters) and `cursor` (the `nextCursor` of the
  previous page).
- Output: `source`, `files` and, when more remain, `nextCursor`. Each file has `path`,
  `bytes` and `binary`.
- `source` is `git` when the root is inside a git work tree: the list is then what
  `git ls-files --cached --others --exclude-standard` gives, so tracked and untracked
  files are listed and whatever `.gitignore` hides is not. Otherwise it is `walk`: the
  directories are read, `.git` and `node_modules` are never entered, and nothing else
  is hidden unless `exclude` says so. Without git installed every root is walked.
- `exclude` globs are matched against the path relative to the root (`*`, `**`, `?`,
  `[...]`, `{a,b}`). A file is left out when it or a directory above it matches:
  `dist` hides the top-level directory, `**/dist` one at any depth, `**/*.log` files
  by extension.
- `binary` is true for a known binary extension, or when the first 8 KiB of the file
  hold a NUL byte. UTF-16 text therefore counts as binary.
- Files are ordered by the UTF-8 bytes of their path, so pages are stable. A page ends
  at `maxResults` files or before `maxOutputBytes`, whichever comes first; `truncated`
  is then true and `nextCursor` is set. A page that cannot hold one file is
  `resource_exhausted`. Each page lists the tree again: a file created or removed
  between two pages may be missed or seen, but never repeated.
- Nothing is listed through a symbolic link (or Windows junction) that ends outside
  the root. A link to a regular file inside the root is listed with that file's size; a
  walk does not enter linked directories. A missing
  `prefix` gives an empty list; a `prefix` that is a file, or that leaves the root, is
  `invalid_input`.
- A path the contract cannot carry (a backslash in a name, more than 1024 characters) is
  left out. More than 500 000 files below one root or prefix is `resource_exhausted`:
  narrow with `prefix`.

### `code.search`

Lines that contain a string or match a regular expression.

- Input: `root`, `query` (one line, at most 1024 characters), `mode` (`literal`, the
  default, or `regex`), `caseSensitive` (default true), `maxMatchesPerFile` (1 to 1000,
  default 20), and either `paths` (1 to 1000 files) or `prefix` (a directory), not both.
  With neither, every file `filesystem.scan` would list is searched, so in a git work
  tree ignored files are not.
- Output: `matches`, `filesSearched` and `filesSkipped`. A match has `path`, `line` and
  `column` (both from 1; the column counts UTF-16 code units) and `preview`: the line,
  or for a line over 200 characters the 200 around the match.
- Files are searched in path order (`paths`: in the order given), lines top to bottom.
  Every occurrence on a line is a match. An empty match of a regular expression is not
  reported.
- Up to 16 files are read ahead of the one being searched, so at most 16 MiB of file
  contents are held. The result is that of reading one file at a time: a file read ahead
  and never reached, because the search stopped first, is not counted.
- Skipped and counted in `filesSkipped`: files over 1 MiB, binary files (as above), and
  named paths that are missing or not files. A named path that leaves the root is
  `invalid_input`.
- `truncated` is true when `maxMatchesPerFile` cut a file short (the search goes on with
  the next file), or when `maxResults` or `maxOutputBytes` ended the search.
- `regex` uses ECMAScript syntax with the `u` flag, applied to one line at a time, so
  `^` and `$` are the ends of a line and a pattern cannot span lines. A pattern over 256
  characters, or one that does not compile, is `invalid_input`; the pattern is never
  repeated in the error.
- Time: the deadline and cancellation are checked between files and between lines. They
  are **not** checked inside a match. One catastrophic pattern on one long line (for
  example `(a+)+$` against a long run of `a`) holds the worker's only thread until the
  match ends: the request's `deadlineMs` cannot interrupt it, heartbeats stop, and what
  ends the task is the worker's lease expiring in Warren. Do not accept regular
  expressions from a source you would not let stall a worker; `literal` has no such
  case.

### `repository.diff`

What differs between a commit and the work tree. Names only, no contents.

- Input: `root` (inside a git work tree) and optionally `base`, a commit id of 7 to 40
  hexadecimal characters. Branch names, `HEAD~1` and anything else are refused before
  git is started. Without `base` the comparison is with `HEAD`.
- Output: `head` (the commit `HEAD` names, or null before the first commit), `branch`
  (null when `HEAD` is detached) and `entries`, ordered by path. An entry has `status`
  (`added`, `modified`, `deleted` or `renamed`), `path`, and for a rename `previousPath`.
- Both forms compare with the work tree as it is now: staged and unstaged changes count,
  and untracked files that `.gitignore` does not hide are `added`. With `base`, commits
  made since are included too. Renames are detected by git (`-M`); a type change or an
  unmerged file is `modified`.
- When the root is a directory below the repository's top, only changes below the root
  are reported, with paths relative to the root.
- `invalid_input`: the root is not in a git work tree, or `base` names no commit there.
  `unsupported`: git is not installed. At most `maxResults` entries, under
  `maxOutputBytes`; `truncated` says when entries were left out.

### How git is run

`filesystem.scan`, `code.search` and `repository.diff` start `git` as a process: an
argument array (never a shell), the root as working directory, at most 32 MiB of
output, and killed when the request is cancelled or late. Its environment is `PATH`
(and `SystemRoot` on Windows) plus settings that turn off the system and user
configuration, prompts, index locks and pathspec magic. Questions that do not depend on
each other are asked at once: a listing starts two git processes together, and
`repository.diff` up to five, then one more. Consequences worth knowing:

- No user configuration means no `safe.directory`. A repository owned by another user
  (a volume mounted into a container, for example) is refused by git: `filesystem.scan`
  then walks it instead, and `repository.diff` answers `invalid_input`.
- The repository's own `.git/config` is still read. `core.fsmonitor` is forced off, but
  a clean filter configured there can run when git compares files. Authorise only
  roots whose repository configuration you trust, or run the worker in a container.
- A root that is not a work tree still costs the listing two git processes, and a
  `repository.diff` that is refused (not a work tree, or an unknown `base`) five: the
  answer is the same as before, and a status still running when the request is refused
  is stopped.

## Native programs

A native backend is any program that follows this protocol. Version 1:

- `program --capabilities` prints one line and exits 0:
  `{"protocol":1,"version":"0.1.0","capabilities":["content.hash"]}`.
- `program` with no arguments reads one line from standard input:
  `{"protocol":1,"id":"…","capability":"content.hash","input":{…},"limits":{…},"deadlineMs":30000}`,
  then prints one line and exits 0. Success:
  `{"id":"…","ok":true,"output":{…},"truncated":false}`. Failure:
  `{"id":"…","ok":false,"code":"invalid_input","message":"…"}`, where `code` is
  `invalid_input`, `unsupported`, `resource_exhausted` or `backend_failed`.
- Its working directory is the request's root. `input.root` is the resolved root.
- Anything else (a second line, an unknown field, another id, a non-zero exit, output
  that does not match the capability) counts as `backend_failed`.

A capability the contract does not list is ignored, so a program cannot add one by
itself.

## The Blood backend

`apps/warren-compute/blood` is such a program, written in
[Blood](https://github.com/anomalyco/blood) and pinned to compiler 0.0.26. It offers
`content.hash`. `test/blood.parity.test.ts` sends the same requests to it and to the
TypeScript backend and requires equal output: files larger than one read, every byte
value, names outside ASCII, missing paths, directories, truncation.

Things to know before relying on it:

- Blood is pre-alpha and promises no compatibility before 1.0. A new compiler release
  can require changes here; the pin is in `package.blood` and in CI.
- Its SHA-256 comes from Blood's `std.crypto`, which Blood's authors mark as unaudited.
  Here a hash is a fingerprint for noticing that a file changed, not a security
  control, and the parity test compares it with Bun's implementation.
- Blood calls its Windows support experimental. The parity tests pass on Windows 11;
  Linux is exercised only in CI.
- The program repeats the path checks itself, but nothing in the operating system holds
  it to them. See the security section of ADR 0021.
- Measured on one Windows laptop: hashing 1000 files takes about 113 ms against about
  170 ms in TypeScript, and starting the program costs about 6 ms, so below about 100
  files TypeScript is faster (E9, E11).
- The other capabilities stay in TypeScript, and the program stays a separate process:
  neither WebAssembly nor a library loaded into the worker was adopted (E9, E11).
