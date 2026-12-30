# Compute

Deterministic work that needs no model: run by a worker, behind one contract, by
whichever backend is available. Design and limits are in
[ADR 0021](adr/0021-compute-backends.md). The worker is
[`apps/warren-compute`](../../warren-compute/README.md); Warren runs without it.

## Status

| Part                                                         | State                                              |
| ------------------------------------------------------------ | -------------------------------------------------- |
| Contract, capability discovery through labels                | Implemented, tested                                |
| TypeScript backend                                           | Implemented, tested                                |
| Native backend runner (process per request)                  | Implemented, tested against a stand-in             |
| Blood backend (`apps/warren-compute/blood`)                  | `content.hash`. Same output as TypeScript in tests |
| Capabilities                                                 | `content.hash` only                                |
| Performance comparison between backends                      | Not measured                                       |
| OS-level limits on a native program (files, network, memory) | None. Use a container                              |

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

`GET /v1/projects/:id/workers` shows what is available: a worker that can hash lists
`compute:content.hash`, and one label per backend such as `compute-backend:typescript`.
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
- No measured comparison exists yet. Starting a process costs time on every request, so
  the TypeScript backend is likely faster for small requests.
