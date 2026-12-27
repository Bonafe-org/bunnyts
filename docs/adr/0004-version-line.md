# ADR 0004 — BunnyTS versions start at 0.x

- **Status**: Accepted
- **Date**: 2026-12-27
- **Supersedes**: n/a

## Context

The packages carry the versions they had in Hyper at the fork: `@bunnyts/cli`
and `create-bunny` 1.5.1, `@bunnyts/core` 1.5.1, `@bunnyts/otel` 2.0.0, and so
on for 55 packages. Nothing has been published under the BunnyTS names and no
project has BunnyTS components installed.

## Problem

A first release numbered 1.5.x says that BunnyTS has a stable API with a
year of releases behind it. It has neither: the public API boundary is not
written down yet, and the numbers describe another project's history.

## Alternatives

1. **Continue at 1.5.x.** Signals continuity with Hyper 1.5 and keeps
   component versions comparable with upstream's. Promises stability we have
   not defined.
2. **Restart at 0.x.** Honest about maturity; under semver, 0.x allows
   breaking changes in minor releases while the API boundary is settled.

## Decision

Restart at 0.x, decided by the project owner on 2026-12-27.

- `@bunnyts/cli`, `create-bunny`, and every component in the registry are
  reset to `0.1.0`. Component versions stay independent of each other from then
  on; the CLI and `create-bunny` are always released together.
- `CHANGELOG.md` keeps the pre-fork entries as history and starts a BunnyTS
  section; pre-fork version numbers in it refer to Hyper.
- `1.0.0` is released when the public API boundary and support policy
  (assessment, roadmap D items 6 and 7) are written and enforced by a test.

## Consequences

- Component versions no longer line up with upstream's. The upstream ledger
  refers to upstream commits, not versions, so porting is unaffected.
- The reset must land before the first publication, because a version on npm
  cannot be reused or lowered afterwards.
- The ten tags inherited from upstream (`v0.1.0`, `v0.1.1`, `v1.0.0` to
  `v1.5.0`) were deleted from the remote on 2026-12-27, on the owner's decision,
  because the release workflow publishes on any `v*` tag and `v0.1.0` was taken.
  They still exist in the upstream repository.
- `tools/__tests__/versions.test.ts` fails if a package reaches `1.0.0` or a
  version constant drifts from its `package.json`.

- `create-bunny` was renamed `create-bunnyts` on 2026-12-27, before any release.
  The owner already had that name on npm. This ADR applies to it unchanged.

## Validation criteria

- No `package.json` in the workspace has a version at or above `1.0.0` when
  the first release is tagged.
- `bunny update` on a project created from the first release reports nothing
  to update.
