---
name: bunny-upstream-port
description: Port one upstream Hyper commit (or one logical group) into BunnyTS through the rename codemod, as a normal pull request. Use after bunny-upstream-triage classified a commit as ported or adapted and the user asked for it to be brought over.
---

# BunnyTS Upstream Port

Brings one accepted upstream change into BunnyTS. The decision to port belongs to `bunny-upstream-triage`; do not port a commit the ledger does not accept.

## Hard rules

- **Nothing goes upstream**, and upstream is never added as a remote, fetched, merged, or cherry-picked in this repository. Work from the separate clone at `hyper-upstream`, beside the main checkout.
- **One upstream commit or logical group per pull request**, opened against `Bonafe-org/bunnyts` and never pushed straight to `main`.
- **Do not reintroduce Hyper's names**, packages, or URLs. Attribution stays in `LICENSE` and `NOTICE` only.
- **Work in your own worktree**, cut from a freshly fetched `origin/main`. Never switch the branch of a checkout you did not create, and never stack a port on another open port.
- **The result meets this repository's bar**, not upstream's: `AGENTS.md` applies in full, including a failing-without-it test for every security fix.

## Workflow

Run the listing script of `bunny-upstream-triage` right before you start and again right before you open the pull request. If the commit is `ALREADY IN PROGRESS` in work that is not yours, stop.

So far nearly every fix was written by hand, starting from a failing test: upstream writes its fixes inside the compiled pipeline, the route maps, or the multi-runtime drivers that BunnyTS declined. A patch worked for files that had not changed here (`ba967d0`, in the CLI). Correct these steps when a port shows them wrong, in the same pull request.

### 0. Patch or by hand?

Use the patch (steps 1 and 2) when the whole commit, or a part that touches its own files, is accepted. When triage accepted a fix that upstream wrote inside a rewrite BunnyTS does not take, there is no patch to apply: write the fix against the code here, starting from a test that fails without it (upstream's test for the bug, renamed, is the first candidate), then continue at step 3.

### 1. Make the patch

The commands assume the main checkout's root, with the clone at `../hyper-upstream`; from a worktree, use absolute paths. Rewrite the commit and its parent with the codemod, in the clone, and diff the two rewritten trees:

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
git fetch origin
git worktree add -b port/<short-sha>-<topic> .claude/worktrees/port-<short-sha> origin/main
cd .claude/worktrees/port-<short-sha> && bun install
git apply --3way --exclude=CHANGELOG.md --exclude=bun.lock --exclude='apps/website/lib/package-perf.json' <path to>/port.patch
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

In the same pull request, update the commit's row in `docs/upstream.md`: class **ported** or **adapted**, the BunnyTS commit, and notes on what was left out or changed. The commit's hash is known only after committing, so the row is a second commit. A part "taken by reading", with no failing test, is said to be so in the notes. A file whose port stopped being mechanical goes under "Permanent divergences".

Name the upstream commit in the pull request body by its SHA and title, as plain text: do not link to it with `#` references or mention upstream accounts, so GitHub notifies no one there.
