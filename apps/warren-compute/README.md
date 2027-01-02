# Bunny Warren — compute worker

Runs deterministic work (hashing files, listing them, searching them, and saying what
changed in a git work tree) as Bunny Warren tasks, so agents do not
spend model tokens on it. It is a Warren worker: Warren does not depend on it.

The contract, the result format and the native protocol are in
[Warren's compute docs](../warren/docs/compute.md); the reasons and the security limits
in [ADR 0021](../warren/docs/adr/0021-compute-backends.md).

## Status

Implemented and tested against a real Warren control plane and PostgreSQL. A Blood
backend exists for `content.hash` and gives the same output as the TypeScript one in
tests. Blood itself is pre-alpha.

| Capability        | TypeScript | Blood |
| ----------------- | ---------- | ----- |
| `content.hash`    | Yes        | Yes   |
| `filesystem.scan` | Yes        | No    |
| `code.search`     | Yes        | No    |
| `repository.diff` | Yes        | No    |

Timed on one machine ([E9](../warren/docs/experiments/E9-compute-backends.md),
[E11](../warren/docs/experiments/E11-native-integration.md)): hashing 1000 files
takes the TypeScript backend about 25 to 40 ms and the Blood program about 140 ms. A
configured native program is still preferred, so leave `WARREN_COMPUTE_NATIVE` unset
unless a measurement of your own favours it. The other capabilities are not planned in
Blood.

`filesystem.scan` and `repository.diff` use `git` when it is on `PATH`. Without it,
scans read the directories and `repository.diff` is `unsupported`.

## Run

```sh
WARREN_WORKER_URL=ws://127.0.0.1:2999/v1/worker/connect \
WARREN_WORKER_TOKEN=wrn_... \
WARREN_COMPUTE_ROOTS=/srv/repos \
bun src/main.ts
```

| Variable                     | Meaning                                                                         |
| ---------------------------- | ------------------------------------------------------------------------------- |
| `WARREN_WORKER_URL`          | `/v1/worker/connect` of the control plane. TLS unless loopback                  |
| `WARREN_WORKER_TOKEN`        | Token of an actor of kind `worker` that is a member of the project              |
| `WARREN_COMPUTE_ROOTS`       | Directories tasks may read, separated like `PATH`. Required; nothing by default |
| `WARREN_COMPUTE_NATIVE`      | Path of a native compute program. Unset: TypeScript only                        |
| `WARREN_COMPUTE_NATIVE_NAME` | Name it is reported under. Default `blood`                                      |
| `WARREN_WORKER_SLOTS`        | Tasks at once, and native processes at once. Default 2                          |

Without `WARREN_COMPUTE_NATIVE`, or when the program cannot be started or does not
answer the probe, the worker logs why and runs everything in TypeScript.

## Indexing a repository

`bun run index` fills Warren's repository index from a work tree: it lists and hashes
the files through the compute backends, reads the declarations and imports of the
TypeScript and JavaScript files that changed, and sends only those. Configuration and
behaviour are in [warren/docs/repository.md](../warren/docs/repository.md#the-indexer).

Start the worker with `WARREN_URL` (Warren's HTTP address) and it also runs
`repository.index` tasks, registering the label `repository-index`.

## Searching contents for context selection

`contentSearch({ registry, root })` in `src/content-search.ts` returns the function
that `selectContext` of `bunny-warren-langgraph` takes as `content`: the files that
mention a word, through `code.search`. It accepts only letters, digits and hyphens, so
a question cannot supply a pattern; `root` must be one the registry may read; and a
word in more than 40 files is reported as too common without listing any.

## The Blood backend

Optional. Without it everything runs in TypeScript.

```sh
# Blood 0.0.26 and Clang 16+ (on Windows also the MSVC build tools and a Windows SDK)
cd blood
blood test                      # the program's own tests, on an in-memory file system
blood build -o warren_compute   # warren_compute.exe on Windows
```

Then start the worker with `WARREN_COMPUTE_NATIVE` set to the built program. The worker
registers `compute-backend:blood`, tries it first for what it offers, and falls back to
TypeScript, visibly, when it fails. `bun test` runs the parity tests whenever the built
program is present; in CI a skipped parity test fails the job.

## Isolation

A native program runs as its own process with no inherited environment, a deadline and
a cap on output. It is **not** confined by the operating system: run this worker in a
container that mounts only the roots, read-only, with no network, before giving it a
program you do not fully trust. See the ADR for the full list.

## Test

```sh
bun test                                   # unit tests
bun --env-file=../warren/.env test         # also against Warren and PostgreSQL
```

`test/contract.test.ts` is the suite every backend must pass, and it checks that two
backends give the same output for the same request. The three newer capabilities have
their own list of backends there, with TypeScript alone on it for now. The tests need
`git` on `PATH`.
