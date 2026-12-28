# Upstream ledger

BunnyTS is a fork of [Hyper](https://github.com/pontusab/hyper). This file is
the record of what has been taken from upstream since the fork and what has
not. The policy behind it is [ADR 0002](adr/0002-upstream-policy.md).

| Fact                 | Value                                                                     |
| -------------------- | ------------------------------------------------------------------------- |
| Upstream repository  | `https://github.com/pontusab/hyper`                                       |
| Fork point           | `ee967594bdb1fb13c5b4a8e075063560d5436725`, 2026-12-25                    |
| Upstream version     | `v1.5.0` plus 22 commits                                                  |
| Last upstream review | 2026-12-27, upstream `main` at `9b5cfac341d3e967a18f157e1cb5398e1fd4945f` |

## Reviewing upstream

Use a separate clone so nothing upstream is ever fetched into this repository,
and send nothing upstream. The script keeps the clone at `../hyper-upstream`,
with pushing disabled, and lists what is new:

```bash
bun .agents/skills/bunny-upstream-triage/scripts/upstream-commits.ts
```

For each new commit, decide its class and add a row to the table below. The
questions that decide a class are in
[`bunny-upstream-triage`](../.agents/skills/bunny-upstream-triage/SKILL.md);
the `upstream-reviewer` agent (`.claude/agents/upstream-reviewer.md`) runs
that review and returns the rows. GitHub's "commits behind" count is not
cleared by this and is not a to-do list: this table is the record.

## Porting a commit

The steps are in
[`bunny-upstream-port`](../.agents/skills/bunny-upstream-port/SKILL.md): rewrite
the upstream commit and its parent with `tools/rebrand.ts` in the clone, take
the diff between the two rewritten trees, and apply it in a BunnyTS branch with
`git apply --3way`. A fix that upstream wrote inside a rewrite BunnyTS does not
take is written by hand instead, starting from a test that fails without it.
Then run `bun run check`, `bun test`, and `bun audit`, add the changelog line,
and open a pull request that names the upstream commit. If `tools/rebrand.ts`
reported a name it has no rule for, add the rule in the same pull request.

The patch procedure has not been exercised yet. Record how the first port went
here.

## Upstream commits since the fork

| Upstream commit | Summary                                                                                                                      | Class    | BunnyTS commit | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `07884b0` (a)   | perf(core): AOT fast paths, sync-first lifecycle, `STRICT_SECURITY` — the fixes it carries                                   | adapted  | —              | Seven reproduced on BunnyTS on 2026-12-27: a static route skips `.derive()` and method-override rejection under `.listen()`; `server` in `meta.headers` is sent; the body limit is not enforced on an unframed `app.fetch()` with a false `Content-Length` (JSON and `rawBody`); sub-apps drop Symbol context keys; an async body schema that fails throws. Upstream wrote them inside the new pipeline, so they are written by hand here, each with a test. Security: due by 2027-01-04. |
| `07884b0` (b)   | Same commit — headers, method-override rejection and the request timeout become opt-in; response helpers stop adding headers | declined | —              | `AGENTS.md`: defaults are the safe choice. `MINIMAL_SECURITY` is the opt-out here. Also declined: their version, bench data, README and website copy.                                                                                                                                                                                                                                                                                                                                     |
| `07884b0` (c)   | Same commit — sync-first `dispatchLifecycle`, compiled `Bun.serve` fast paths                                                | pending  | —              | Question: does it help under the strict default, measured with `tools/lab`? Ported with `b8444d0` and `d8172b4` as one group, or not at all.                                                                                                                                                                                                                                                                                                                                              |
| `b8444d0`       | chore(core): remove unused `AppContext` import                                                                               | pending  | —              | Only meaningful with `07884b0` (c).                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `3d47597`       | docs(readme): link to website benchmarks                                                                                     | declined | —              | Upstream's README and domain.                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `d8172b4`       | perf(core): generalize Bun route compilation, body parity                                                                    | pending  | —              | One group with `07884b0` (c): the state between the two has a body-limit bypass when `server` is `null`. Its two fixes do not apply to the code here.                                                                                                                                                                                                                                                                                                                                     |
| `9b5cfac` (a)   | feat(core,client): typed route maps, `createRpcClient`, typed `routerToClient`                                               | declined | —              | BunnyTS has its own answer: `createTypedClient` with `.safe()`, `@bunnyts/client-effect`, and one shape for the inferred and generated clients. Read for ideas: typing a client from a chained app, `*` in `applyPathParams`, `FormData` for bodies with a `Blob`.                                                                                                                                                                                                                        |
| `9b5cfac` (b)   | Same commit — form bodies: field cap, 400 on prototype keys, repeated keys as arrays, multipart coercion                     | adapted  | —              | `parseBodyAuto` here is still the fork-point code; a small port by hand. Breaking for urlencoded bodies.                                                                                                                                                                                                                                                                                                                                                                                  |
| `9b5cfac` (c)   | Same commit — `ctx.defer()`                                                                                                  | pending  | —              | Written into the pipeline of `07884b0` (c); follows that decision.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `9b5cfac` (d)   | Same commit — `GroupBuilder.guard()` / `.derive()`, typed verbs                                                              | declined | —              | Rewrites `routing/group.ts`, which changed here, on top of the route maps declined in (a). Read for ideas.                                                                                                                                                                                                                                                                                                                                                                                |

A commit that bundles unrelated changes is split into parts, one row each.

Classes: **ported** (applied as is after the rename), **adapted** (applied
with changes), **declined** (not wanted, with the reason), **pending**.

## BunnyTS-only changes

| Commit    | Change                                                                          |
| --------- | ------------------------------------------------------------------------------- |
| `39f4f05` | Rebrand: names, packages, binary, registry host, identity                       |
| `2aa433e` | Text files check out with LF on every platform                                  |
| `df4383e` | Registry emits forward-slash component paths on Windows                         |
| `56c5d53` | `@bunnyts/client`: `createTypedClient<typeof router>()`                         |
| `c3cd208` | `tools/lab/`: randomized block experiments (ADR 0003)                           |
| `4fed1a4` | `@bunnyts/client-effect`: an Effect client with typed failures                  |
| `0c3ed95` | One shape for the inferred and the generated client, held by a test             |
| `504c735` | `createTypedClient`: `.safe()` and `ClientError.is(status)`                     |
| `8f8a221` | `@bunnyts/effect`: `routePolicy`, `fails`, results recorded in the route's type |
| `5f95ab8` | `@bunnyts/effect-otel`: Effect spans through OpenTelemetry                      |

This table lists what decides an upstream review, not every change:
`CHANGELOG.md` is the full record.

## Permanent divergences

None yet. A file is listed here once porting upstream changes to it has
stopped being mechanical.
