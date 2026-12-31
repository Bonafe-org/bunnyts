# E9 — Compute workloads per backend

- **Date**: 2026-12-29
- **Status**: Run for the TypeScript backend on all four workloads, and later for the
  Blood backend on `content.hash`, the one workload it implements
  ([With the Blood backend](#with-the-blood-backend)). The other three have no native
  implementation, so nothing is known about them.

## Hypothesis

The comparison this experiment exists for, a native backend against the TypeScript one
on identical requests, cannot be made yet: there is no native backend that implements
these workloads. What can be tested now is narrower:

On a repository of about a thousand files, the TypeScript backend answers each compute
workload in under one second, cold or warm, inside the contract's result limits.

## Baseline

None. These are the first numbers for these workloads; they are the baseline a native
backend will later be measured against, with this same script.

## Method

Script: `experiments/e9-compute-backends.ts <directory> [warm] [native program]`.

For each case and each backend it starts a new process, builds a `ComputeRegistry` with
that one backend (so nothing can fall back), and sends the same request eleven times
through `ComputeRegistry.execute`: the first call is **cold** (fresh process, nothing
compiled or cached by the runtime), the next ten are **warm**. Input validation, root
authorisation and output validation are therefore inside every measurement, as they are
for a real task. Warren, PostgreSQL, NATS and the worker connection are not involved.

| Case                  | Request                                                               | Items counted |
| --------------------- | --------------------------------------------------------------------- | ------------- |
| `filesystem.scan`     | Every page of the root, each page up to 10 000 files and 192 KiB      | Files listed  |
| `content.hash`        | The first 1000 paths of that listing (listed before the clock starts) | Files hashed  |
| `code.search literal` | `resolveInside`, case-sensitive, whole root, 5 matches per file       | Files read    |
| `code.search regex`   | `resolve[A-Z]\w+\(`, whole root, 5 matches per file                   | Files read    |
| `repository.diff`     | Work tree against `HEAD`                                              | Entries       |

- Variables: the case. The backend would be the second variable; only `typescript` was
  available.
- Metrics, one JSON line per call: wall-clock duration, items per second, and the peak
  resident memory of the process so far (`process.resourceUsage().maxRSS`).
- Repetitions: 1 cold and 10 warm calls per case, one run of the script.
- Directory: this repository's work tree while this change was uncommitted: 1247 files
  listed (1234 tracked, the rest new), 22 changed or untracked paths. The first 1000
  listed files hold 6.1 MB.
- Environment: one Windows 11 laptop (Intel Core Ultra 9 185H, 32 GB), NTFS on a local
  SSD, Bun 1.5.0, git 2.45.1. Other programs were running. The operating system's file
  cache was warm before the cold calls (the tree had just been read by other tools), so
  "cold" here means a cold process, not a cold disk.

## Result

TypeScript backend, durations in milliseconds.

| Case                  | Items      | Cold  | Warm min | Warm median | Warm max | Items/s, warm median | Peak RSS after cold | Peak RSS after all 11 |
| --------------------- | ---------- | ----- | -------- | ----------- | -------- | -------------------- | ------------------- | --------------------- |
| `filesystem.scan`     | 1247 files | 117.3 | 84.4     | 91.1        | 94.6     | 13 693               | 57.7 MB             | 74.8 MB               |
| `content.hash`        | 1000 files | 334.7 | 304.1    | 355.5       | 556.1    | 2 899                | 77.3 MB             | 86.8 MB               |
| `code.search literal` | 1244 files | 357.8 | 299.5    | 323.6       | 538.8    | 3 867                | 62.5 MB             | 73.7 MB               |
| `code.search regex`   | 1244 files | 403.4 | 319.7    | 352.8       | 471.6    | 3 584                | 60.1 MB             | 78.2 MB               |
| `repository.diff`     | 22 entries | 132.1 | 103.5    | 111.4       | 115.1    | 202                  | 45.5 MB             | 46.9 MB               |

Other facts from the same run:

- `filesystem.scan` returned everything in one page. No result was cut by
  `maxOutputBytes`.
- Both searches read 1244 files and skipped 3 (binary or over 1 MiB). The literal found
  10 matches. The regex found 134 and reported `truncated`, because some files had more
  than the 5 matches allowed per file; every file was still read.
- No call failed.

## Interpretation

The expectation held on this machine: every case finished in 0.56 s or less, the
slowest single call being one warm `content.hash`.

What the numbers suggest, without proving it:

- A cold process cost between 21 and 51 ms more than the warm median, except for
  `content.hash`, whose cold call was faster than its warm median. Start-up is not what
  dominates these workloads at this size.
- `filesystem.scan` and `repository.diff` are mostly the cost of starting git: the scan
  runs two git processes and then reads the first 8 KiB of every file; the diff runs
  five and reads no files. About 100 ms for a diff of 22 entries is process start-up on
  Windows, not work proportional to the repository.
- Hashing and searching both came to roughly 0.3 ms per file. Both open the files one
  after another, and the files are small (6 kB on average), so this is more likely the
  cost of opening a file on this system than of hashing or matching. The run does not
  separate the two.
- Warm maxima of 470 to 560 ms next to medians near 340 ms show interference from the
  rest of the machine; ten repetitions on a laptop in use do not support finer
  comparisons than "about a third of a second".
- Memory grew by 1 to 18 MB over ten repeated calls. Whether that is garbage not yet
  collected or something retained was not investigated.

For a later native backend, this means the measurable room is in per-file cost and in
process start-up, and that the native runner's own process per request has to be
counted against whatever it saves.

## With the Blood backend

Added the same day, once a Blood program existed for `content.hash`
(`apps/warren-compute/blood`, Blood 0.0.26). The script was run three times with the
program as its third argument; it measures the native backend only on the cases it
offers. Durations in milliseconds, 1000 files (6.3 MB), same machine.

| Run | TypeScript cold | TypeScript warm median | Blood cold | Blood warm median |
| --- | --------------- | ---------------------- | ---------- | ----------------- |
| 1   | 207.7           | 184.1                  | 121.6      | 114.5             |
| 2   | 171.6           | 160.9                  | 114.7      | 113.6             |
| 3   | 163.6           | 175.1                  | 112.6      | 111.0             |

- Blood hashed 1000 files in about 113 ms against about 170 ms: roughly a third less,
  process start included. Both backends returned the same hashes (the parity tests).
- **The TypeScript figures here are about half of those in the table above**, measured
  hours earlier on the same machine with the same script. The machine was doing
  something else then, or the file cache was colder. Compare the two backends within
  this table only.
- The saving is about 60 ms per thousand files. For requests of fewer than about 100
  files Blood is slower, because starting the program costs about 6 ms
  ([E11](E11-native-integration.md)).
- Memory is not compared: the script reports the worker's process, not the program's.

What was decided from this, before the TypeScript backend read several files at once
(the next section reverses the first point):

- **Blood stays the first choice for `content.hash` where the program is built.** The
  gain is real and small.
- **The other three workloads are not being written in Blood.** `filesystem.scan` and
  `repository.diff` get their answers from `git`, which a program limited to files and
  standard I/O cannot start; walking the directories instead lists a different set of
  files, so the two backends would disagree. `code.search` with a regular expression
  would need JavaScript's regular-expression semantics from another engine. Literal
  search over given paths could be done and might gain a similar third of 0.3 s; that
  is not enough to carry a second implementation and its parity tests.

## With several files open at once

Added 2026-12-30. The run above could not tell the cost of opening a file from the cost
of hashing or matching it. Timing the stages apart on this repository (1295 files, the
first 1000 holding 5.3 MB) did:

| Stage, one file at a time                      | Milliseconds |
| ---------------------------------------------- | ------------ |
| Resolve the real path of 1000 files            | 49           |
| `stat` 1000 files                              | 30           |
| Read 1000 files                                | 31 to 43     |
| SHA-256 of their 5.3 MB, already in memory     | 2.8          |
| Search 6.5 MB line by line, regular expression | 9 to 10      |

Hashing and matching are a few percent of the time. The rest is file-system calls made
one after another. `content.hash` and `code.search` now keep up to 16 files open, read
ahead of the one whose result is being used, and `content.hash` reads a file of up to
256 KiB in one piece. Order, counts, truncation and refusals are unchanged
(`apps/warren-compute/test/concurrent-reads.test.ts` passes on the old code too).

Same script, three runs of 1 cold and 10 warm calls each, before and after, on the same
machine within a few minutes. Milliseconds; the cold column lists the three runs.

| Case                  | Items | Before: cold | Before: warm median | After: cold | After: warm median |
| --------------------- | ----- | ------------ | ------------------- | ----------- | ------------------ |
| `content.hash`        | 1000  | 221/186/172  | 176.6               | 46/52/42    | 41.0               |
| `code.search literal` | 1266  | 263/204/174  | 167.0               | 70/72/77    | 58.7               |
| `code.search regex`   | 1266  | 243/207/191  | 180.3               | 92/85/82    | 71.5               |
| `filesystem.scan`     | 1269  | 121/71/76    | 57.7                | 70/76/69    | 54.9               |
| `repository.diff`     | 3 / 5 | 64/75/74     | 56.1                | 65/68/60    | 55.2               |

- `content.hash` takes about a quarter of the time and `code.search` about a third. The
  two cases that were not changed did not move, which is the check that the machine was
  in the same state for both halves.
- What is left in `code.search` is mostly `git`: listing the files starts two git
  processes, about 55 ms here, as `filesystem.scan` shows.
- Peak memory of the process after eleven calls was 88 to 91 MB for `content.hash`
  against 83 MB before, and within 3 MB for the searches.
- More than 16 at a time was tried on the stages alone: 32 and 64 files gained 7 to 9 ms
  per thousand files. 16 was kept, for the smaller memory bound.

This also changes what a native backend can offer. The room the first run pointed at,
per-file cost, was the cost of waiting for one file before asking for the next, and it
is gone without a second implementation. Compared again in randomized blocks on 1000
files ([PERF-0001](../../../../docs/performance.md)), the TypeScript backend took 25 ms and
the Blood program 139 ms, process start included. **Blood is no longer the faster backend
for `content.hash`.** Its program reads one file after another; whether it could read
several at once was not tried.

## Not covered

- **A native backend for anything but `content.hash`**, and the memory of the native
  program.
- A cold disk cache, a network or slow file system, Linux or macOS.
- Larger repositories. One of about 1250 small files says little about 100 000 files,
  where the full listing made for every scan page and the one-file-at-a-time reads will
  matter more. Paging itself was not exercised: one page held everything.
- Large files, long lines, and expensive regular expressions.
- Directories that are not a git work tree (the walk).
- Concurrency: one request at a time.
- The path through Warren: task creation, dispatch to the worker, storing the result.
- Variance between runs: one run of the script, so the spread above is within one
  process per case only.
- Memory of a native program. The script reports the worker process, which would not
  include a separate native process.

## Reproduce

```sh
cd apps/warren
bun experiments/e9-compute-backends.ts ../.. 10
```

The directory's contents decide the numbers, so a different checkout gives different
item counts. With a native program that follows the protocol in
[compute.md](../compute.md), pass its path as the third argument; it is then measured
on the same requests, and cases it does not offer are printed as skipped:

```sh
bun experiments/e9-compute-backends.ts ../.. 10 /path/to/native-program
```
