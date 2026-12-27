# ADR 0002 — Relationship with upstream Hyper

- **Status**: Proposed
- **Date**: 2026-12-27
- **Supersedes**: n/a

## Context

BunnyTS forked from Hyper (`https://github.com/pontusab/hyper`) at commit
`ee967594bdb1fb13c5b4a8e075063560d5436725` (2026-12-25). The rebrand rewrote
lines in about 82% of the tree (699 of 854 files), almost all of it mechanical
renaming. Upstream is a single-maintainer project that shipped v1.0.0 through
v1.5.0 in four days, so it will keep moving.

## Problem

A plain `git merge` or `git cherry-pick` of an upstream commit will conflict
textually in nearly every file it touches, because our side renamed the same
lines. Without a process the choices collapse into two bad ones: never take
upstream fixes (including security fixes), or re-do the rename by hand each time.

## Alternatives

1. **Track upstream by merge.** Keeps ancestry, but every merge conflicts and
   upstream decides our architecture by default.
2. **Hard fork, never look back.** No sync cost, but we lose security fixes to
   code that is still 99% shared.
3. **Selective port through the rename codemod.** Rewrite the upstream tree
   with `tools/rebrand.ts`, then apply the resulting change like any other
   patch, one upstream commit (or logical group) at a time.

## Decision

Alternative 3. Upstream is a source of patches, not a branch we merge.

- Every upstream commit after the fork point is classified in
  `docs/upstream.md` as **ported**, **adapted**, **declined**, or **pending**,
  with the BunnyTS commit that carried it when there is one.
- A ported change goes through the same pull request, review, and CI as any
  other change. It is never pushed straight to `main`.
- Security fixes are triaged first and within one working week of being seen.
- BunnyTS-only capabilities need no upstream counterpart and are listed in the
  same file so the divergence stays legible.
- Attribution stays in `LICENSE` and `NOTICE`.

## Consequences

- Git ancestry with upstream ends at the fork point. The ledger in
  `docs/upstream.md` is the record instead, so it has to be kept current.
- `tools/rebrand.ts` becomes load-bearing and needs a rule whenever upstream
  introduces a new name.
- The cost of porting grows with real (non-rename) divergence in a file. When
  a file has diverged enough that porting stops being mechanical, that file is
  recorded as a permanent divergence and upstream changes to it are read for
  ideas only.

## Validation criteria

- The first upstream commit after the fork point is ported using only the
  documented procedure, and the time it took is written in the ledger.
- No upstream commit older than 30 days is left as **pending**.
