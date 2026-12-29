# ADR 0019 — Deterministic compute runs in a worker, behind one contract

- **Status**: Accepted
- **Date**: 2026-12-29

## Problem

Agents spend model tokens on work a program does exactly: hashing files, listing a
repository, searching text. Warren had no place to run such work and no way to say
which of several implementations ran it. A native implementation in
[Blood](https://github.com/anomalyco/blood) is wanted for speed, but Blood is pre-alpha,
calls Windows support experimental, and is not installed everywhere Warren runs.

## Alternatives

1. Run compute inside the control plane. It shares a process with heartbeats, lease
   expiry and dispatch, so a long scan would delay all three.
2. Load native code into the worker (a shared library through `bun:ffi`, or
   WebAssembly). Fastest to call. A fault in pre-alpha native code then takes the worker
   down or corrupts it, and nothing bounds its time or memory.
3. A separate program per request, spoken to over standard input and output.
4. A long-lived native process serving many requests. Avoids start-up cost, but needs
   request multiplexing, restart logic and protection against one request's state
   reaching the next.

## Decision

A new worker app, `apps/warren-compute`, and option 3 for native code.

- **Contract** (`src/compute/domain.ts`, exported as `bunny-warren/compute`). A request
  names a capability, a schema version, a deadline and limits; a result carries the
  output, whether it was cut short, and which backend produced it. Each capability has
  an input and an output schema. Errors are one of six codes.
- **Tasks**. A request is the input of an ordinary task of kind
  `compute.<capability>`. Nothing in the worker protocol changes.
- **Discovery**. The worker registers the label `compute:<capability>` for everything
  it can run and `compute-backend:<name>` for each backend it has. A task asks for a
  capability with `requiredLabels`. Labels already exist and are already listed by
  `GET /v1/projects/:id/workers`.
- **Backends**. The TypeScript backend runs in the worker and offers every capability.
  A native backend is optional, is tried first for the capabilities it advertises, and
  is a separate process: one per request, started with no inherited environment, given
  one JSON line, expected to answer with one.
- **Nothing a native program says is believed unchecked.** Its answer must parse, carry
  the request's id, match the capability's output schema and fit the size limit.
- **Fallback is visible.** When a native backend fails in a way another backend might
  not (`backend_failed`, `unsupported`), the next backend runs and the result records
  `provenance.fallback`; the event is logged and counted. An error that would repeat
  anywhere (`invalid_input`, `deadline_exceeded`, `cancelled`, `resource_exhausted`) is
  returned as it is.
- **Paths**. The worker is started with a list of directories. A request's `root` must
  resolve, after following links, to one of them or below; every other path is relative
  to that root and is refused if it leaves it. With no list the worker does not start.

Persistent native processes, WebAssembly and a shared library are left until a
measurement shows that process start-up matters for a real workload.

## Trade-offs

- A process per request costs start-up time on every call. Not yet measured.
- The contract lists capabilities in Warren's core, so adding one is a change to
  Warren, not only to a worker. That is the price of checking every backend's output.
- Agents cannot start compute tasks without a person (ADR 0017). Compute is meant to be
  started by people and services; agents will read its results through other routes.
- A result must fit one worker frame. Output is capped at 192 KiB; larger answers are
  cut and marked `truncated`.

## Security

What the process boundary gives: a deadline, a cap on output, no inherited environment
variables, and a kill when the task is cancelled or the worker stops.

What it does **not** give:

- The operating system does not stop a native program from reading outside the root or
  from opening a network connection. Path checks are made by the worker before the
  program starts and on the TypeScript backend's every access; a native program is
  trusted to stay inside. Run the worker in a container with only the roots mounted and
  no network to enforce it (ADR 0012).
- Memory and CPU are not capped.
- On Windows a child process always receives the variables Windows needs to start a
  program (`SystemRoot`, `PATH`, `TEMP`, `USERPROFILE` and seven more). `PATH` is
  replaced with the system directory; the others cannot be withheld.
- Killing the program does not kill processes it started itself.

Two capabilities added later bring their own limits:

- `filesystem.scan` and `repository.diff` start `git`, without the user's or the
  system's configuration and with literal pathspecs. The repository's own
  `.git/config` is still read, so a filter configured there can run. Index only
  repositories you trust, or run the worker in a container.
- `code.search` with `mode: "regex"` runs the pattern in the worker's thread. A pattern
  that backtracks badly on one long line holds that thread until the task's lease
  expires; the deadline cannot interrupt it.

File contents never appear in an error message, and a backend's unexpected error is
replaced with a fixed text before it leaves the worker.

## What was measured afterwards

- **Blood for `content.hash`** is about a third faster than TypeScript at 1000 files
  and slower below about 100 (E8). It stays preferred where it is built.
- **The other capabilities stay in TypeScript.** Two of them depend on `git`, and
  regular-expression search depends on JavaScript's semantics; a second implementation
  would not give the same answers, or not for a gain worth its upkeep (E8).
- **One process per request stays.** Starting the program costs about 6 ms. A library
  in the worker's process or a WebAssembly module could save at most that, and would
  give up the kill on deadline, the output cap and crash containment. Blood's WASI
  target cannot read files at all (E10).

## Migration

None. One export is added to `bunny-warren`, and one new app.

A defect found on the way is fixed here: a worker whose result was larger than a frame
dropped it and kept renewing the lease, so the task never ended. The worker client now
fails such a task permanently.
