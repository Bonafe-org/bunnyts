---
name: bunny-perf-survey
description: Walk the BunnyTS monorepo and find where time actually goes, before anything is rewritten. Use when asked to review, audit or improve performance across the project or a package, to find slow code, or as the first step before choosing between TypeScript, Rust and Blood for a piece of code.
---

# BunnyTS Performance Survey

Find the places worth changing, with a number for each. This skill ends with a list of measured costs; choosing an implementation for one of them is [`bunny-perf-language-choice`](../bunny-perf-language-choice/SKILL.md).

## Rules

- **A pattern is not a finding.** The scanner points at places to time. Report a place only with a measurement of it on this machine.
- **Time the stages apart.** One number for a whole operation cannot say whether the time is file-system calls, a process starting, or computation, and the remedy differs for each. `content.hash` looked like slow hashing; the hash was 2.8 ms of 200.
- **Read the whole path before timing it.** What a function does per request, per item and once at start-up decides which cost matters.
- **Never weaken a check to save time.** Path validation, size limits, constant-time comparison, auth and the security headers stay on every path (`AGENTS.md`, Security). A change that removes one is not an optimisation.
- Read-only: this skill changes no source file. Scratch scripts go in a temporary folder outside the repository.

## Procedure

### 1. List the places

```bash
bun .agents/skills/bunny-perf-survey/scripts/survey.ts            # every package and app
bun .agents/skills/bunny-perf-survey/scripts/survey.ts apps/warren-compute/src
bun .agents/skills/bunny-perf-survey/scripts/survey.ts --json
```

It reads text, so it misses what it has no pattern for. Add by hand:

- every handler on the request path of `packages/core/src/` that the hot-path cases in `tools/bench-packages.ts` do not cover;
- every workload in `apps/warren-compute/src/typescript/`;
- anything in `apps/warren/src/` that runs per task, per heartbeat or per event;
- programs started one after another outside a loop (two `await runGit(...)` in a row): the scanner has no pattern for them, and two of the three changes of the first pass were there;
- what the existing numbers already flag: `apps/website/lib/package-perf.json`, `docs/experiments/`, `apps/warren/docs/experiments/`.

The scanner does not read the ledger, so it lists settled places too. Skip what the ledger, [`docs/performance.md`](../../../docs/performance.md), settled on the current code. Re-open a row only when the code under it changed or the row names a condition that now holds.

### 2. Rank before measuring

Order by how often the code runs times what it plausibly costs: per request first, then per item of a large list, then per task, then once per command. Code that runs once at a prompt for under 100 ms is not worth a row.

### 3. Time each place, stage by stage

Write a scratch script that calls the real code on real input (this repository is a fair input for file workloads; say its size) and times each stage alone: resolve, stat, read, compute, write, spawn. For each stage report the median of at least seven runs after a warm-up, and say that the file cache was warm. Where the real input is new files (a build's output, a fresh checkout), also time files nothing has opened yet: the first open can be most of the cost, and a warm-only number hides it.

Then classify the place by its largest stage:

| Largest stage                                                                   | Class          | Usual remedy                                                                                                                                 |
| ------------------------------------------------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| File or network calls, one after another                                        | waiting        | Several at once, bounded. Same language                                                                                                      |
| Starting a program                                                              | start-up       | Fewer programs: one for the list, or none                                                                                                    |
| Computation in a Bun built-in (hashing, compression, JSON, regular expressions) | already native | No other language helps: Bun runs these in native code. A synchronous one called per item can move to its asynchronous form, several at once |
| Computation in TypeScript                                                       | computing      | A better algorithm first; then a candidate for `bunny-perf-language-choice`                                                                  |
| A dependency (TypeScript compiler, a driver)                                    | dependency     | Call it less, cache, or use workers                                                                                                          |

### 4. Report

For each place: path and line, how often it runs, the stage table, its class, and the remedy you would try. Then the places you looked at and dropped, with the number that dropped them, and what you could not measure (a cold disk, Linux, a large repository, anything needing PostgreSQL or NATS when they are not running). Do not write "should be faster": write what was measured or that it was not.
