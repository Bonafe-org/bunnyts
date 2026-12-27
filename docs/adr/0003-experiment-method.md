# ADR 0003 — How performance claims are measured

- **Status**: Proposed
- **Date**: 2026-12-27
- **Supersedes**: n/a

## Context

The repository has four benchmark tools (`tools/bench.ts`, `bench-suite.ts`,
`bench-techempower.ts`, `bench-packages.ts`). Each measures a variant once, or
a few rounds back to back, and reports a single number. The published table in
`apps/website/lib/benchmark-data.json` was measured by upstream on an Apple M4
before the fork; the docs page says so.

## Problem

A single run cannot separate a real difference from machine noise, and running
variant A to completion before variant B attributes any drift (thermal state,
background load) to the variant. We have no way to say whether a change made
something faster, and no history to compare against.

## Alternatives

1. **Keep single-shot numbers and widen the CI budget slack.** Cheap, and
   hides regressions smaller than the slack.
2. **Adopt an external benchmarking service.** Adds a dependency and sends
   source or binaries to third-party workers.
3. **Randomized block experiments with recorded seeds, run on our own
   machines.** Each block runs every variant once in a seeded random order;
   variants are compared within blocks; the result is an interval, not a point.

## Decision

Alternative 3, implemented in `tools/lab/`.

- An experiment has an identifier (`EXP-NNNN`), a hypothesis written before
  the run, a baseline variant, a seed, and a fixed number of blocks.
- The record written to `docs/experiments/results/` holds every raw sample,
  the executed order, the environment (Bun revision, CPU, commit), and a
  bootstrap confidence interval for the median within-block difference.
- A difference is reported as real only when that interval excludes zero.
- A number is published (website, README, release notes) only if a committed
  record backs it and the text names the machine it was measured on.
- Randomized-input ("Monte Carlo") workloads draw their inputs from the same
  seed, so a run can be replayed exactly. Repeating a fixed benchmark is
  repetition, not Monte Carlo, and is described as such.

## Consequences

- Experiments take longer than a single run. They are for decisions and
  published claims; the existing fast budget gates in CI stay as they are.
- Results from different machines are never pooled. Each record is comparable
  only with records from the same environment.
- The existing tools keep working. Moving the HTTP load scenarios onto this
  design is separate work.

## Validation criteria

- `EXP-0001` is reproducible: the same seed on the same commit and machine
  gives an interval that overlaps the committed one.
- An A/A experiment (the same variant twice) yields an interval that contains
  zero.
