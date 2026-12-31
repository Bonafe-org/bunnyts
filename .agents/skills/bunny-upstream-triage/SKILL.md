---
name: bunny-upstream-triage
description: Decide, commit by commit, whether changes in upstream Hyper (pontusab/hyper) that BunnyTS does not have should be ported, adapted, or declined, and record the decision in docs/upstream.md. Use when GitHub shows the fork as "commits behind", when asked to review or sync upstream, or on a recurring upstream check.
---

# BunnyTS Upstream Triage

BunnyTS is a fork of Hyper that takes upstream as a source of patches, not as a branch to merge ([ADR 0002](../../../docs/adr/0002-upstream-policy.md)). "Commits behind" on GitHub is therefore never cleared by merging: each upstream commit is classified in the ledger, [`docs/upstream.md`](../../../docs/upstream.md), and only what earns it is ported.

## Hard rules

- **Nothing goes upstream.** No push, pull request, issue, or comment on `pontusab/hyper`. Every `gh` command names `--repo Bonafe-org/bunnyts`.
- **Upstream never enters this repository.** Do not add it as a remote, fetch it, merge it, or cherry-pick from it here. Read it from the separate clone the script keeps at `hyper-upstream`, beside the main checkout, whose push URL is disabled.
- **Triage decides; it does not port.** The output is a classification and a reason per commit. Porting is `bunny-upstream-port`, one pull request per upstream commit or logical group.
- **Read the diff, not the title.** A commit message is a claim by its author. Classify from what the code does.
- **Reproduce a claimed fix before accepting it.** Write a test for the bug against BunnyTS as it is, in a scratch folder outside the repository, importing `packages/<name>/src/index.ts` by absolute path. A fix for a bug that does not reproduce here is not needed here.

## Workflow

### 1. List what is unreviewed

```bash
bun .agents/skills/bunny-upstream-triage/scripts/upstream-commits.ts
```

It works from any directory, branch, or worktree: it fetches `origin` and reads the ledger and the code at `origin/main`, not from the checkout. It clones or fetches upstream, then prints every commit after the fork point that is not settled, oldest first, with:

- its state: **not in the ledger**, **pending**, or **accepted, not ported**, with the class of each part; a commit pending for more than 30 days is marked overdue (ADR 0002);
- open pull requests and `port/*` branches that name it;
- security or breaking wording in its message or in the lines it adds to upstream's changelog (a hint about the author's words, not about the code);
- its size and the packages it touches, each with the number of BunnyTS commits there since the rebrand: a busy package may hold our own answer in files upstream never saw;
- which of its files BunnyTS changed after the rebrand (the patch may not apply cleanly there);
- files it modifies that do not exist here (usually added by an earlier unported commit).

`--json` gives the same as data.

The first lines count the states and name the settled commits whose notes say to read them again on a condition: check whether that condition now holds.

**`ALREADY IN PROGRESS` ends the work on that commit** (or on the part the pull request covers): name the pull request and go on. If the script warns that it could not read pull requests, list them yourself before accepting anything. Work that is under way in another session but not pushed does not show up; `git worktree list` may show its branch.

A pending commit is read again in full, and its named question answered, or the report says what answering it takes.

### 2. Read each commit

```bash
git -C ../hyper-upstream show --stat <sha>
git -C ../hyper-upstream show <sha> -- <path>     # the parts that matter
```

For large commits, read by area: source before tests, tests before docs. Compare with the file here (`packages/…` keeps its path; `hyper` in a path becomes `bunny`).

Split a commit that bundles unrelated changes into parts, `(a)`, `(b)`, …, and classify each. In the ledger each part gets its own row, as `` `07884b0` (a) ``.

### 3. Classify

Ask these in order. The first that applies decides.

1. **Does it fix a security problem, or a bug that gives wrong results, in code BunnyTS still has?** Port or adapt. Security fixes come first and within one working week ([ADR 0002](../../../docs/adr/0002-upstream-policy.md)). Check it against `AGENTS.md`'s security rules: a fix that weakens a default is not a fix here.
2. **Does BunnyTS already have it, or its own answer to the same need?** Decline, naming ours. Check `CHANGELOG.md` under `[Unreleased]`, the "BunnyTS-only changes" table, and the package's source and docs page, including files upstream does not have. Two APIs for one job is a cost to every user.
3. **Does it contradict a decision of this project?** Decline, naming the decision: an ADR in `docs/adr/`, `docs/support-policy.md`, the frozen surface in `docs/api/`, `AGENTS.md`, or versions (packages here are `0.x`).
4. **Is it only upstream's own business?** Decline: their version numbers and release notes, their domain, branding, website copy, benchmark numbers measured on their tree, their CI.
5. **Is it an improvement users here would want** (performance, a feature, a clearer error)? Weigh benefit against cost:
   - cost rises with the number of touched files that changed here since the rebrand, with public API changes (`bun run api:update` will show them), with breaking changes, and with size;
   - a change to a file listed under "Permanent divergences" in the ledger is read for ideas only;
   - performance claims count only if they can be measured here (`bun run bench`, `bun run bench:packages`).
     Then: **ported** if the renamed patch applies as is, **adapted** if it needs changes, **declined** if the cost is not worth it, **pending** only when a named question must be answered first.
6. **Does it depend on an earlier commit?** It takes that commit's class unless it stands alone.

A fix can be accepted while the commit around it is not. When the fix is written inside a rewrite that is declined or pending, the class is **adapted** and the port is a re-implementation by hand against the code here, with upstream's tests for it. Say so in the notes.

Never classify from size or age alone, and never leave a commit without a reason.

### 4. Report

For each commit give: the class, the reason in one or two sentences, the evidence (files read, the BunnyTS code it overlaps), the risk of porting, and the order in which to port what was accepted (dependencies first, security first).

End with the ledger rows, ready to paste:

```markdown
| `07884b0` (a) | perf(core): AOT fast paths — the fixes | adapted | — | Reproduced here; by hand, with tests. |
| `07884b0` (b) | perf(core): AOT fast paths — opt-in defaults | declined | — | `AGENTS.md`: defaults stay safe. |
```

and with the new "Last upstream review" value: the date and the upstream `main` commit reviewed.

### 5. Record

When asked to record the decision, edit `docs/upstream.md` on a branch and open a pull request against `Bonafe-org/bunnyts`:

- the commit table and the "Last upstream review" row;
- the "BunnyTS-only changes" table, if a capability that decided a class is missing from it;
- "Permanent divergences", for files a declined rewrite will keep changing upstream.

A commit accepted but not yet ported keeps its class with an empty BunnyTS commit; `bunny-upstream-port` fills that in.

## What the ledger is for

GitHub's "commits behind" count will keep growing and is not a to-do list. The ledger is the record: a commit is handled when it has a class and a reason there, whether or not its code is here.
