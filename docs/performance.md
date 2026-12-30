# Performance ledger

Where the time in BunnyTS was measured, what was tried, and which implementation each
place keeps. The language of a piece of code is decided here by a comparison, not by
preference: TypeScript on Bun, Rust or Blood, whichever a record shows is fastest with the
same answers. The method is [ADR 0003](adr/0003-experiment-method.md); the procedure is
in `.agents/skills/bunny-perf-survey` and `.agents/skills/bunny-perf-language-choice`, and
the `performance-engineer` agent (`.claude/agents/performance-engineer.md`) follows both.

Numbers in one row come from one machine and are comparable only with each other. A row
says what would re-open it; without that, a settled row is not measured again.

| Fact           | Value                                                                         |
| -------------- | ----------------------------------------------------------------------------- |
| Last full pass | 2026-12-30, Windows 11, commit `2d7f684` with the changes of the pass applied |
| Records        | `docs/performance/records/`                                                   |
| Kernels        | `docs/performance/kernels/`                                                   |

## Decisions

| Place                                                                                                    | Date       | Compared (median)                                                                                                                                                                                                                                             | Kept                                                                         | Record                                                                                           | Re-open when                                                                                                                     |
| -------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `apps/warren-compute`: `content.hash`, 1000 files, 5.3 MB                                                | 2026-12-30 | TypeScript 16 files at once, in process: 25.2 ms. TypeScript one at a time: 171.1 ms. Rust kernel, process per call, 8 threads: 28.9 ms; 1 thread: 76.1 ms. Blood 0.0.26 backend program, process per call: 138.6 ms                                          | TypeScript, 16 files at once                                                 | [PERF-0001](performance/records/PERF-0001.json)                                                  | Requests of 50 000 files or more become usual, or a native backend can stay running between requests                             |
| `packages/cli`: `bunny compress`, 90 files, 2.4 MB                                                       | 2026-12-30 | Files nothing has opened yet: one at a time 1920.9 ms, sixteen at once 391.4 ms (−1541.4, interval −1595.5 to −1443.7). Files already read: 333.6 ms and 89.4 ms (−242.8, interval −249.2 to −236.0)                                                          | TypeScript, sixteen files at once, encoders on the thread pool               | [PERF-0004](performance/records/PERF-0004.json), [PERF-0005](performance/records/PERF-0005.json) | Assets of hundreds of megabytes each become usual (sixteen are held in memory), or the encoders stop running off the main thread |
| `apps/warren-compute`: `listFiles` (`filesystem.scan`, `code.search`), 1276 files                        | 2026-12-30 | In a work tree: git asked twice in a row 39.5 ms, both at once 27.2 ms (−11.8, interval −13.0 to −10.4). Outside one, 90 files: 13.6 ms and 15.7 ms (+2.0, interval 1.4 to 2.4)                                                                               | TypeScript, both git questions at once                                       | [PERF-0002](performance/records/PERF-0002.json), [PERF-0006](performance/records/PERF-0006.json) | Roots outside a work tree become the usual case, or one git command can answer both                                              |
| `apps/warren-compute`: `repository.diff` against HEAD                                                    | 2026-12-30 | Git in three rounds 84.1 ms, in two 57.0 ms (−26.3, interval −28.6 to −23.9)                                                                                                                                                                                  | TypeScript, status started with the first round                              | [PERF-0003](performance/records/PERF-0003.json)                                                  | The git commands it runs change                                                                                                  |
| `apps/warren-compute`: `filesystem.scan` after the listing (`FileInspector`, binary sniff), 1276 files   | 2026-12-30 | Not compared. Stages: `lstat` and link checks 12.8 ms, first 8 KiB of each file 6.8 ms, sort and output limits 0.9 ms, of 50.9 ms for the request                                                                                                             | TypeScript as it is: already 32 files at once, and under 1 ms is computation | None                                                                                             | Listings of 50 000 files or more become usual                                                                                    |
| `packages/core`: the request path, and the hot-path packages                                             | 2026-12-30 | Not compared. `bun run bench:packages`: 0.93 µs a request for bare core; `compress` +8.74, `etag` +5.82, `idempotency` +4.56, `session` +3.33, `msgpack` +3.30, `auth-jwt` +3.11 µs. `bun run bench`: p50 3.2 µs on both gated routes, budgets 250 and 300 µs | TypeScript as it is                                                          | None                                                                                             | A budget in `tools/bench.ts` or the `bunny bench --tests` gate fails, or [EXP-0010](experiments/EXP-0010.md) is run again        |
| `packages/cli`: `planFileRemovals`, `findUntrackedComponentFiles`, and the same loop in `add` and `diff` | 2026-12-30 | Not compared. One component of 10 files: 2.6 ms. All 59 packages at once, 442 files: 160.4 ms, 80.8 ms of it the per-file symlink check (`resolveSafeProjectPath`); `bunny doctor`'s scan 59.6 ms                                                             | TypeScript as it is: once per command, under 100 ms at any usual size        | None                                                                                             | A command handles thousands of files in one run                                                                                  |
| `packages/client`: `subscribe` (SSE)                                                                     | 2026-12-30 | 20 000 events of 100 B: 0.8 µs an event. 20 events of 1 MB in 4 KiB chunks: 284.9 ms as it is, 255.4 ms searching only the new part (one run each, not a block design)                                                                                        | TypeScript as it is                                                          | None                                                                                             | Events near the 1 MiB limit become usual                                                                                         |
| `apps/warren-langgraph`: copy of the task output through JSON (`adapter.ts`)                             | 2026-12-30 | 49 KB of state: 17.6 µs a copy; `structuredClone` 3.3 µs, but it does not give the same value (no `toJSON`, keeps `undefined`)                                                                                                                                | TypeScript as it is: once per task, next to model calls of seconds           | None                                                                                             | Outputs of megabytes become usual                                                                                                |

## Notes on the rows

### PERF-0001

- Windows 11, warm file cache, this repository as input. 30 randomized blocks.
- SHA-256 of the 5.3 MB already in memory is 2.8 ms. The work is opening files, so the
  language of the hashing loop is not what is being compared; how many files are open at
  once is.
- Rust with 8 threads is level with TypeScript (3.3 ms slower, interval −0.2 to 4.3, not
  distinguishable from zero) while paying a process start each call. It is a kernel
  without the protocol, the limits or the deadline, so the real backend would be no
  faster than this.
- The Blood program reads one file after another. Whether Blood can read several at once
  was not tried.
- The TypeScript variant measured is the one in
  [#89](https://github.com/Bonafe-org/bunnyts/pull/89). The Blood program is the one on
  `feat/warren-context-content` and is not on `main`.
- `variants.ts` and the record's parameters name folders of the machine the run was made
  on; to run it again, point them at a checkout.

### The pass of 2026-12-30

- One Windows 11 laptop (Intel Core Ultra 9 185H, 22 logical processors, 32 GB), Bun
  1.5.0, git on `PATH`, warm file cache, other programs running. PostgreSQL and NATS
  were not running, so nothing in `apps/warren/src` was timed.
- The scanner listed 38 places. Eight were timed (some hold several of the 38), three changed. Rows without a record
  are medians of nine runs after two warm-ups from a scratch script, not a block design:
  enough to drop a place, not to publish a number.
- **No place qualified for a Rust or Blood kernel.** In every `apps/warren-compute`
  workload the time is git starting and file-system calls; the TypeScript left over is
  under 1 ms of a 51 ms scan. `rustc` 1.100.1 and Blood 0.0.26 were present and were not
  used.

### PERF-0002, PERF-0006

- `listFiles` asked git whether the root is a work tree and, when it is, for the listing.
  Starting git costs about 10 ms here, so the two in a row were most of the 39.5 ms. Both
  now start together, and the listing is ignored when the root is not a work tree.
- Outside a work tree that second process is waste: 2.0 ms on a walk of 90 files. The
  cost is the start of one process and does not grow with the tree.
- `filesystem.scan` as a whole, nine runs: 61.3 ms before, 50.9 ms after.
- `before-files.ts` is the file as it was. `PERF_ROOT` names another root.

### PERF-0003

- Six git processes: where the root is (11 ms alone), then `HEAD` and the branch, then
  `diff` and `status`. `status` is the longest (30 ms alone) and needs no earlier answer,
  so it starts with the first round, which now also asks for `HEAD` and the branch.
- The checks still run in the same order and before the status is looked at. A request
  that is refused stops the status it started.
- The work tree had uncommitted changes during the run; both variants saw the same ones.

### PERF-0004, PERF-0005

- Input: 90 real `.js`, `.json`, `.map`, `.md`, `.css` and `.html` files of 2 KB to
  600 KB taken from `node_modules`, 2.43 MB, standing in for a built site. Not a real
  build output.
- Stages one file at a time, files nothing had opened yet: read 1314 to 1649 ms, writes
  112 to 122 ms, brotli 90 to 95 ms, zstd 65 to 69 ms, `lstat` 20 to 22 ms, gzip 10 to
  11 ms. Read again later, the same 90 files take 9.3 ms: the first open of a new file
  is what is slow on this machine (a virus scanner is the likely cause; not verified).
  A build leaves its files in that state, so PERF-0004 is the case `bunny compress`
  meets here.
- Tried 2, 4, 8, 16 and 32 files at once, five runs each: 986.8, 615.8, 463.6, 402.2 and
  360.6 ms on new files; 187.0, 121.1, 105.0, 86.1 and 82.2 ms on files already read.
  Sixteen was kept: past it the gain is small and each file in flight is held in memory.
- The bytes written are those of the synchronous encoders; the run checks a hash of every
  file written before timing anything, and a test compares them file by file.
- `run.ts` calls the lab directly because each trial needs a folder with nothing
  compressed yet, prepared outside the clock, which `compare.ts` cannot do.
- Not measured: Linux or macOS, a cold disk, a site of thousands of files.
