# Experiments

Measurements that back an engineering decision or a published number. The
method is [ADR 0003](../adr/0003-experiment-method.md); the code is in
`tools/lab/`.

| ID                      | Question                                                               | Result                                                                |
| ----------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------- |
| [EXP-0001](EXP-0001.md) | What do the default security settings cost per request?                | See the page; one machine, in-process dispatch                        |
| [EXP-0002](EXP-0002.md) | Does the runner report differences between identical apps?             | At the expected 5% rate                                               |
| [EXP-0003](EXP-0003.md) | How fast is `GET /json` next to Hono, Elysia, and `Bun.serve()`?       | Level with Elysia and `Bun.serve()`; default security costs 4% to 11% |
| [EXP-0004](EXP-0004.md) | How long does the CLI take to start?                                   | 46 ms, 28 ms more than an empty script                                |
| [EXP-0005](EXP-0005.md) | Which engine should `bunny codemod` use?                               | `bun lint`: 16 of 16 correct, nothing to install                      |
| [EXP-0006](EXP-0006.md) | What do the lint rules cost?                                           | 0.1 s on 191 files, five times `bun lint` alone                       |
| [EXP-0007](EXP-0007.md) | Does type checking keep up with many routes?                           | 1000 routes and a client: 141 ms                                      |
| [EXP-0008](EXP-0008.md) | What does each app add to a workspace?                                 | Nothing to install; about 23 ms to check                              |
| [EXP-0009](EXP-0009.md) | What does the API add to a desktop app?                                | 30 ms to start, 18 MB of memory, 76 MB on disk                        |
| [EXP-0010](EXP-0010.md) | Is upstream's compiled request pipeline faster under default security? | 2% to 12% on a `GET` with no input; not measurable elsewhere          |
| [EXP-0011](EXP-0011.md) | How much CPU does a request cost, over seven kinds of route?           | Level with Elysia except on errors; Hono and Fastify spend more       |
| [EXP-0012](EXP-0012.md) | Do the slowest answers get worse with connections or size?             | Not visibly, next to `Bun.serve()`; p99 is noisy                      |
| [EXP-0013](EXP-0013.md) | Does the comparison hold over random traffic?                          | Yes: less CPU than Elysia, Hono, and Fastify                          |
| [EXP-0014](EXP-0014.md) | What does a compiled app cost to build, start, and keep?               | 20 ms to start, 21 MB of memory; 1.7 MB more than `Bun.serve()`       |
| [EXP-0015](EXP-0015.md) | What does `agentRoutes()` add to a streamed run?                       | 3.3 µs per event                                                      |

## Writing an experiment

1. Copy the section headings of `EXP-0001.md` into `EXP-NNNN.md` and fill in
   the hypothesis, baseline, variables, and controlled conditions **before**
   running anything.
2. Add `tools/lab/exp-NNNN-<slug>.ts`. Define one `Variant` per condition; a
   trial returns one number. Call `runExperiment()` and `writeRecord()`.
3. Run it, commit the record in `results/`, then write the results and
   conclusions from the record.

`runExperiment()` runs every variant once per block in a seeded random order
and compares variants within blocks, so drift that affects the whole machine
cancels out. It reports the median within-block difference with a bootstrap
confidence interval. Treat a difference as real only when the interval excludes
zero.

## Rules

- A single interval that excludes zero is not enough for a difference under 2%
  ([EXP-0002](EXP-0002.md)). Run again with another seed.
- Records from different machines are not comparable and are never averaged.
- A record is never edited by hand. To correct one, run again.
- Inputs that are drawn at random come from the experiment's seed.
- Close other heavy processes first, and say in the write-up if you could not.

## Regressions

`bun run bench:regression [commit]` compares the core with another commit, in a
temporary worktree. Every measurement gets a fresh process, and the two versions
alternate in random order. It fails only when the whole 99% interval is above a
10% slowdown (`LAB_LIMIT`), because shared CI machines are noisy. Smaller
slowdowns need an experiment. CI runs it on every pull request, against the
branch it merges into.

## Scheduled runs

`.teamcity/settings.kts` describes an optional nightly job for a self-hosted
TeamCity server. It runs the experiments with `LAB_OUT` set and keeps the
records as build artifacts. Nothing in BunnyTS depends on it: without that
server the experiments run the same way from a terminal. The settings have not
been imported by a server yet.
