# ADR 0002 — Language boundaries

- **Status**: Accepted
- **Date**: 2027-01-02

## Context

A candidate can be written in another language. Blood is the preferred one in this project and is
pre-alpha; it must be possible and never required. Loading native code into Akasha's own process would
let one bad pointer end it.

## Decision

- **Three separate facts**: the source language, the implementation language and the backend. Rust can
  be a library or a program, and those differ more than Rust and C do.
- **One contract for all backends**, `RuntimeAdapter`. It opens a session, because a cold start and a
  warm call are different measurements.
- **Backends in this order**: a program that talks JSON lines, a C library, WebAssembly. A program works
  for every language and every type JSON has.
- **Native code is loaded in a child process.** A crash there is a result, not the end of Akasha.
- **Libraries take numbers and arrays of numbers.** Strings and objects need a layout that both sides
  agree on, which is what a program's JSON already is.
- **Compilers are found, not installed.** One that is missing is reported.
- **A change of language is never applied.** It is reported as a change of architecture.

## Consequences

- A program pays tens of microseconds for each call. `kernelNs` shows what its own work took.
- Blood's support is what the tests build, with version 0.0.26, and nothing else is claimed.
- Node-API and WASI wait for a case the three backends do not serve.
