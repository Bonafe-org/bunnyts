# Upstream ledger

BunnyTS is a fork of [Hyper](https://github.com/pontusab/hyper). This file is
the record of what has been taken from upstream since the fork and what has
not. The policy behind it is [ADR 0002](adr/0002-upstream-policy.md).

| Fact                 | Value                                                  |
| -------------------- | ------------------------------------------------------ |
| Upstream repository  | `https://github.com/pontusab/hyper`                    |
| Fork point           | `ee967594bdb1fb13c5b4a8e075063560d5436725`, 2026-12-25 |
| Upstream version     | `v1.5.0` plus 22 commits                               |
| Last upstream review | 2026-12-27, upstream `main` still at the fork point    |

## Reviewing upstream

Use a separate clone so nothing upstream is ever fetched into this repository.

```bash
git clone https://github.com/pontusab/hyper ../hyper-upstream
cd ../hyper-upstream
git log --oneline ee967594bdb1fb13c5b4a8e075063560d5436725..origin/main
```

For each new commit, decide its class and add a row to the table below.

## Porting a commit

```bash
cd ../hyper-upstream
git checkout --detach <upstream-commit>
bun run ../bunnyts/tools/rebrand.ts --dry-run   # new unmapped names show up here
bun run ../bunnyts/tools/rebrand.ts
git diff --binary HEAD~1 > ../port.patch        # after committing the rewrite locally
```

Rewrite the parent commit the same way, take the diff between the two
rewritten trees, and apply it in a BunnyTS branch with `git apply --3way`. Then
run `bun run check`, `bun test`, and `bun audit`, add the changelog line, and
open a pull request that names the upstream commit. If `tools/rebrand.ts`
reported a name it has no rule for, add the rule in the same pull request.

This procedure has not been exercised yet: there has been no upstream commit to
port. Record how the first port went here.

## Upstream commits since the fork

| Upstream commit | Summary  | Class | BunnyTS commit | Notes |
| --------------- | -------- | ----- | -------------- | ----- |
| —               | none yet |       |                |       |

Classes: **ported** (applied as is after the rename), **adapted** (applied
with changes), **declined** (not wanted, with the reason), **pending**.

## BunnyTS-only changes

| Commit    | Change                                                    |
| --------- | --------------------------------------------------------- |
| `39f4f05` | Rebrand: names, packages, binary, registry host, identity |
| `2aa433e` | Text files check out with LF on every platform            |
| `df4383e` | Registry emits forward-slash component paths on Windows   |
| `56c5d53` | `@bunnyts/client`: `createTypedClient<typeof router>()`   |
| this one  | `tools/lab/`: randomized block experiments (ADR 0003)     |

## Permanent divergences

None yet. A file is listed here once porting upstream changes to it has
stopped being mechanical.
