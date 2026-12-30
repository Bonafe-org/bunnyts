# E11 — Is a process per request the bottleneck for the native backend?

- **Date**: 2026-12-29
- **Status**: Run three times. A process per request is not the bottleneck at the sizes
  Warren uses. **WebAssembly and loading the program as a library were not adopted, and
  neither was built**: the first cannot do the work, and the second could save at most
  what is measured here.

## Hypothesis

Starting the Blood program for every request costs enough that loading it into the
worker's process, as a shared library through `bun:ffi` or as WebAssembly, would be
worth losing the isolation a separate process gives.

## Baseline

The native runner as built (ADR 0021): one process per request, request and answer as
one line of JSON each. Compared with the TypeScript backend on identical requests.

## Method

Script: `experiments/e11-native-integration.ts <directory> <native program> [repeats]`.

- **Start alone**: 15 times, start the program, ask what it offers, read the answer.
  No work is asked of it.
- **`content.hash`** for the first 1, 10, 100 and 1000 non-binary files of the
  repository's listing: one unmeasured call, then 15 measured, through
  `ComputeRegistry.execute` with a single backend, so validation is inside every
  measurement and nothing can fall back. The median is reported.

Subject: this repository, Blood 0.0.26 program built with `blood build`, Bun 1.5.0,
one Windows 11 laptop, files already in the system cache. Three runs of the script.

Before measuring, the two alternatives were checked for whether they could do the work
at all:

- **WebAssembly.** `blood build --target wasm32-wasip1` fails to link this program:
  `open`, `getcwd` and `readlink` are undefined. Blood's documentation says its WASI
  target supports standard input and output only, not the file system. A WebAssembly
  build could therefore only compute on bytes the worker reads and hands over.
- **Shared library.** Blood can emit one (`--emit cdylib`) with exported functions
  that take byte slices. It was not built.

## Result

Milliseconds, median of 15, for each of the three runs.

| Measure                  | TypeScript          | Blood, process per request | Blood minus TypeScript |
| ------------------------ | ------------------- | -------------------------- | ---------------------- |
| Start and describe       |                     | 6.0, 6.4, 6.4              |                        |
| `content.hash`, 1 file   | 0.5, 0.5, 0.4       | 6.9, 7.0, 7.0              | +6.4, +6.5, +6.6       |
| `content.hash`, 10 files | 2.0, 2.2, 2.5       | 7.8, 11.6, 8.0             | +5.8, +9.4, +5.5       |
| `content.hash`, 100      | 18.0, 17.9, 18.4    | 17.0, 16.5, 18.0           | −1.0, −1.4, −0.4       |
| `content.hash`, 1000     | 173.5, 169.7, 220.3 | 112.6, 112.4, 130.2        | −60.9, −57.3, −90.1    |

## Conclusion

The hypothesis did not hold.

- **Starting the process costs about 6 ms**, and that is nearly all of the difference
  at one file. It is the most that loading the program in-process could save per
  request.
- **Above about 100 files the process is already paid for.** At 1000 files Blood is
  about a third faster with the process start included (at the time; see the last
  section of [E9](E9-compute-backends.md) for what changed).
- **Where the 6 ms matters, TypeScript is already under a millisecond.** A request for
  a handful of files is not a workload that needs a native backend.
- **In the indexer** the cost is small: it hashes in requests of 400 files, so this
  repository takes four, about 25 ms of a run that takes 600 ms or more.

Decisions:

- **Keep one process per request.** It gives a kill on deadline, an output cap, a
  near-empty environment and a crash that cannot take the worker with it (ADR 0021). A
  library in the worker's process gives up all four for at most 6 ms a request.
- **WebAssembly: not adopted.** It cannot read files on Blood's WASI target, and
  hashing bytes handed over by the worker competes with Bun's own hasher, not with a
  process start.
- **Shared library through `bun:ffi`: not adopted, not built.** Revisit only for a
  workload of very many very small requests that TypeScript cannot serve.

## Not covered

- A shared library was not built or timed. The 6 ms is an upper bound on its gain, not
  a measurement of it.
- Linux and macOS, where starting a process usually costs less than on Windows.
- A cold disk cache, large files, and capabilities other than `content.hash`.
- Memory of the native process.

## Reproduce

```sh
cd apps/warren-compute/blood && blood build -o warren_compute    # .exe on Windows
cd ../../warren
bun experiments/e11-native-integration.ts ../.. ../warren-compute/blood/warren_compute
```
