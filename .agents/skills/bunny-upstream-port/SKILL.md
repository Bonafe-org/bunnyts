---
name: bunny-upstream-port
description: Port one upstream Hyper commit (or one logical group) into BunnyTS through the rename codemod, as a normal pull request. Use after bunny-upstream-triage classified a commit as ported or adapted and the user asked for it to be brought over.
---

# BunnyTS Upstream Port

Brings one accepted upstream change into BunnyTS. The decision to port belongs to `bunny-upstream-triage`; do not port a commit the ledger does not accept.

## Hard rules

- **Nothing goes upstream**, and upstream is never added as a remote, fetched, merged, or cherry-picked in this repository. Work from the separate clone at `../hyper-upstream`.
- **One upstream commit or logical group per pull request**, opened against `Bonafe-org/bunnyts` and never pushed straight to `main`.
- **Do not reintroduce Hyper's names**, packages, or URLs. Attribution stays in `LICENSE` and `NOTICE` only.
- **The result meets this repository's bar**, not upstream's: `AGENTS.md` applies in full, including a failing-without-it test for every security fix.

## Workflow

No upstream commit has been ported with this procedure yet. On the first port, expect to correct these steps, and correct them here and in `docs/upstream.md` in the same pull request.

### 0. Patch or by hand?

Use the patch (steps 1 and 2) when the whole commit, or a part that touches its own files, is accepted. When triage accepted a fix that upstream wrote inside a rewrite BunnyTS does not take, there is no patch to apply: write the fix against the code here, starting from a test that fails without it (upstream's test for the bug, renamed, is the first candidate), then continue at step 3.

### 1. Make the patch

The commands start at this repository's root, and the clone is `../hyper-upstream` from there. Rewrite the commit and its parent with the codemod, in the clone, and diff the two rewritten trees:

```bash
cd ../hyper-upstream
git checkout --quiet --detach <sha>~1
bun run ../bunnyts/tools/rebrand.ts
git add -A && git commit --quiet -m "renamed parent"
git tag -f port-parent

git checkout --quiet --detach <sha>
bun run ../bunnyts/tools/rebrand.ts --dry-run   # a name with no rule shows up here
bun run ../bunnyts/tools/rebrand.ts
git add -A && git commit --quiet -m "renamed commit"

git diff --binary port-parent HEAD > ../port.patch
git checkout --quiet --detach origin/main && git tag -d port-parent
```

These commits exist only in the clone, which cannot push.

If the dry run reports a name `tools/rebrand.ts` has no rule for, add the rule in the same pull request.

### 2. Apply it

```bash
cd ../bunnyts
git checkout -b port/<short-sha>-<topic> origin/main
git apply --3way --exclude=CHANGELOG.md --exclude=bun.lock --exclude='apps/website/lib/package-perf.json' ../port.patch
```

The excluded files are regenerated or written by hand here. Resolve conflicts by reading both sides: where BunnyTS changed the same code on purpose, ours wins and the port becomes **adapted**. Leave out the parts triage declined (their version bumps, release notes, bench numbers, branding).

### 3. Bring it up to this repository's bar

- Versions stay `0.x`; bump a changed package only if it has not been bumped since the last release.
- Follow "When you change a component" or "When you add a new package" in `AGENTS.md`: docs page, `bun run bench:packages` (or `--bundle-only`), `bun run build:snapshots`, `bun run api:update` when a public export changed.
- Add a `CHANGELOG.md` line under `[Unreleased]` in this project's words. Mark breaking changes.
- Run `bun install` if dependencies changed.

### 4. Verify

```bash
bun run check
bun test
bun audit
```

Report what ran and what did not. Do not claim a performance gain that was not measured here.

### 5. Record

In the same pull request, update the commit's row in `docs/upstream.md`: class **ported** or **adapted**, the BunnyTS commit, and notes on what was left out or changed. If this was the first port, write how the procedure went and how long it took where the ledger asks for it. A file whose port stopped being mechanical goes under "Permanent divergences".

Name the upstream commit in the pull request body by its SHA and title, as plain text: do not link to it with `#` references or mention upstream accounts, so GitHub notifies no one there.
