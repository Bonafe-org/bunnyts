# State of BunnyTS, December 2026

A discovery pass over this repository, upstream Hyper, and the private lab
infrastructure on 2026-12-27, with the plan that follows from it. Everything
under "Current state" was read or run that day. Proposed work is marked as
proposed; nothing here is done unless section H lists it.

## What changed after this was written

Checked on 2026-12-28. The sections below are kept as they were on the 27th.

- The test suite passes on Windows, and CI runs it on `windows-latest`. CI also
  runs the scaffold and Next.js gates on Linux and Windows, and the desktop
  gate on Linux, Windows, and macOS.
- Upstream is no longer at the fork point. `docs/upstream.md` has the commits
  reviewed since, and none has been ported yet.
- The CI job named "request-boundary fuzz" ran no tests: its script looked for
  a file name that doesn't exist, and the root script discarded the error. The
  corpus did run, as part of `bun test`. Both scripts are fixed.
- `@bunnyts/client` had never run on Node.js, although its docs said it did. It
  now builds into an installable package, and a gate runs it on Node.js
  ([ADR 0007](adr/0007-client-distribution.md)).
- Still absent: Expo and React Native, and any integration with an LLM library.

## A. Current state

### Repository

- A Bun workspace: 55 packages under `packages/`, `apps/hello`, `apps/website`
  (Next.js: site, docs, registry, registry MCP), four example apps.
- **Distribution is a component registry, not npm packages.** 53 of the 55
  packages are `private: true` and are copied as source into a user's project
  by `bunny add`. Only `@bunnyts/cli` and `create-bunny` are meant for npm.
  Each component has its own version; `bunny update` compares versions.
- `@bunnyts/core` 1.5.1 has no runtime dependencies and is organised as
  `runtime`, `routing`, `http`, `security`, `schema`, `tooling`, `adapters`.
- The CLI has 21 commands: `init`, `add`, `remove`, `update`, `diff`, `list`,
  `doctor`, `dev`, `build`, `test`, `bench`, `typecheck`, `security`,
  `routes`, `openapi`, `client`, `mcp`, `env`, `compress`, `help`, `version`.
- Bun `>=1.5.0` (pinned 1.5.0), TypeScript 5.9.2, MIT. `LICENSE` keeps the
  Midday Labs AB copyright line; `NOTICE` credits Hyper and disclaims
  affiliation.
- Quality gates, on GitHub Actions (ubuntu only): lint, format, typecheck,
  tests, AOT tests, micro-benchmark budgets, fuzz, native-only check,
  `bun audit`, docs examples type-check (268 examples), `bunny security`,
  per-route bench budget, registry graph and website build. All green on
  `main`.
- Release workflow publishes the two npm packages on a `v*` tag with
  provenance. **It has never run for BunnyTS.**

### What is not live

| Thing                        | State on 2026-12-27                                           |
| ---------------------------- | ------------------------------------------------------------- |
| `https://bunnyts.bonafe.org` | Returns 404. The registry, docs, and `/mcp` are not deployed  |
| `@bunnyts/cli` on npm        | Not published                                                 |
| `create-bunny` on npm        | Not published. Renamed `create-bunnyts` after this assessment |
| `bun create bunny`           | Cannot work until both of the above exist                     |
| `bunnyts` on npm             | Placeholder `0.0.0`, owned by Bonafé                          |

The CLI falls back to a bundled registry snapshot, so a locally built CLI
works offline. Nobody outside this repository can install BunnyTS today.

### Upstream

- The real upstream is `https://github.com/pontusab/hyper`.
  `https://github.com/hyperjs/hyper` does not exist.
- Fork point `ee96759` (2026-12-25) is still upstream `main`: zero commits to
  port.
- Upstream is one maintainer (133 of 136 commits), with no stated stability
  policy, and released v1.0.0 to v1.5.0 between 2026-12-21 and 2026-12-24.
- The rebrand touched 699 of 854 files, mechanically. Layout is unchanged;
  17 files were renamed. `tools/rebrand.ts` maps upstream names to ours.

### Local baseline (Windows 11, Core Ultra 9 185H, Bun 1.5.0)

- `bun run check`: pass. `bun audit`: no vulnerabilities in 581 packages.
- `bun test`: **1449 pass, 21 fail, 11 skip.** CI does not see the failures
  because it runs only on Linux. By cause:

| Cause                                                       | Tests | Where                                           |
| ----------------------------------------------------------- | ----- | ----------------------------------------------- |
| Creating symlinks needs a privilege Windows users lack      | 7     | `static`, `cli` (audit, compress, safe-changes) |
| Temp folder removed while SQLite still holds the file       | 4     | `cache`, `rate-limit`, `idempotency`, `session` |
| Fake `bunx` is a `#!/bin/sh` script; error text differs     | 4     | `create-bunny`                                  |
| `SIGTERM` / `SIGINT` cannot be delivered to a child process | 3     | `core` graceful shutdown                        |
| Test compares against a POSIX path or glob separator        | 2     | `cli` rewrite, `website` sitemap                |
| Pseudo-terminal output differs                              | 1     | `cli` spinner                                   |

These look like test portability problems, with two that need a closer look
as product behaviour: graceful shutdown on Windows, and whether the SQLite
stores release their file on dispose.

### Lab infrastructure

Bonafé runs a private, self-hosted engineering stack (issue tracker, CI server,
OpenTelemetry pipeline, job queue). It was inspected for this assessment and
has no experiment or benchmarking machinery of its own, so the statistical
method was built in this repository (`tools/lab/`). How that stack will run
scheduled experiments is planned outside this repository.

## B. Architectural assessment

**Preserve**

- The registry model and per-component versions. It is the product's
  distinguishing property and the reason security defaults matter so much.
- The `core` domain layout, the zero-dependency rule, and the `native-only`
  check.
- The existing gates, and the rule that a security fix ships with a test.
- `tools/rebrand.ts` as the only description of the rename.

**Improve**

- Tests on Windows, then a Windows job in CI. The primary development machine
  is Windows and currently cannot get a green run.
- Benchmarks: single-shot numbers become interval estimates with history
  (ADR 0003).
- `docs/adr/0001-roadmap.md` describes upstream's finished milestones. It
  should be marked historical once a BunnyTS roadmap ADR is accepted.

**Extract: not yet.** The logical domains in the mandate already exist as
directories and packages (core, HTTP inside core, CLI, modules as components,
integrations as components, tooling inside core and the CLI, intelligence as
`mcp`, `dev-mcp`, `llms-txt`, and the agent rules). Nothing needs its own
release cadence today.

**Replace: nothing.** No component was found that is worth rewriting before
there is a user.

**Postpone**

- A `@bunny/*` npm namespace. The repository uses `@bunnyts/*`, the `bunnyts`
  npm name is ours, and ownership of the `@bunny` scope is unknown. Under the
  registry model the scope is visible to users only through `@bunnyts/cli`.
  Changing it means repeating the rebrand for no user benefit.
- Effect v4, Better Auth, and database tooling beyond what exists
  (`effect`, `better-auth`, and ORM recipes are already there).
- Distributed benchmark workers.

## C. Lab integration plan

| Need                  | Use                                              | Status    |
| --------------------- | ------------------------------------------------ | --------- |
| Experiment method     | `tools/lab/` in this repository                  | Done      |
| Pull request checks   | GitHub Actions                                   | Keep      |
| Scheduled experiments | A pinned, idle agent on self-hosted CI           | Proposed  |
| Experiment telemetry  | `@bunnyts/otel` in the bench apps to a collector | Proposed  |
| Distributed runs      | Not before a second machine exists               | Postponed |

A laptop that shares cores between the load generator, the server, and
everything else gives noisy absolute numbers. The block design compensates
within a run. It does not make runs from different days comparable, so
scheduled runs need pinned cores and an idle check.

## D. Scenario B roadmap

In dependency order. Items 1 to 3 need the owner; the rest do not.

1. **Decide the names** (`@bunnyts/*` kept, as recommended above) and secure
   them on npm: the `@bunnyts` organisation and `create-bunny`.
2. **Deploy `apps/website` to `bunnyts.bonafe.org`** following
   `docs/hosting-bunnyts-bonafe-org.md`, then run `bunx bunny doctor` against it.
3. **First release**: reset versions to 0.x ([ADR 0004](adr/0004-version-line.md),
   decided), dry-run the release workflow, then tag.
4. Make the test suite pass on Windows and add `windows-latest` to CI.
5. Accept ADR 0002 and port the first upstream commit by the documented
   procedure when one appears.
6. Write the public API boundary: which exports of `core` and which CLI
   flags, config keys, and registry JSON fields are covered by semver. Add an
   API snapshot test so a breaking change fails CI unless declared.
7. Write the support policy: Bun versions, TypeScript versions, platforms,
   and how deprecations are announced.
8. Replace ADR 0001 with a BunnyTS roadmap ADR.

## E. Scenario C roadmap

What makes each later capability cheap, and what to build first.

| Capability                    | Already present                                                          | Missing piece                                                                          |
| ----------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| Component ecosystem           | Registry, schema, CLI, offline snapshot                                  | Third-party registries: signing and a trust model                                      |
| Unified project configuration | `bunny.config.json` with a JSON Schema                                   | One documented schema covering env, build, and components                              |
| Auth                          | `auth`, `auth-jwt`, `session`, `oauth`, `better-auth`, `clerk`, `workos` | A guide that picks one path per use case                                               |
| Database                      | ORM recipes, SQLite stores                                               | Migrations and schema tooling. Decide by ADR whether this is in scope                  |
| Observability                 | `otel`, `evlog`, `log`, `sentry`, `timing`                               | A default dashboard; trace-to-route mapping in `bunny doctor`                          |
| Type-safe contracts and SDKs  | `client` (typed, no codegen), `openapi` and adapters                     | Generated SDK packages for non-TypeScript consumers                                    |
| AI and agents                 | `mcp`, `dev-mcp`, registry `/mcp`, `llms-txt`, agent rules               | Machine-readable project metadata from one command (`bunny routes --json` is the seed) |
| Testing and benchmarking      | `testing`, `bunny test`, `bunny bench`, `tools/lab/`                     | `bunny bench` reporting intervals from the same statistics                             |

The first three steps toward C, after B is done: project metadata as a stable
JSON contract; `bunny bench` built on the lab statistics; a registry trust
model so components can come from outside this repository.

## F. Immediate implementation plan

Done in this change (section H). Next, each small enough for one pull request:

1. Windows test portability, by cause, in the order of the table in section A.
2. `windows-latest` in the CI test job once item 1 is green.
3. A/A experiment (`EXP-0002`) to validate that the lab reports no difference
   when there is none.
4. Move one HTTP scenario from `tools/bench-suite.ts` (BunnyTS, Hono, Elysia,
   raw `Bun.serve()` on `GET /json`) onto the lab runner as `EXP-0003`.
5. API surface snapshot test for `@bunnyts/core`.

## G. Risks and dependencies

| Risk                                                                 | Consequence                                                                 | Mitigation                                                  |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Nothing is published or deployed                                     | No user can try BunnyTS; every other milestone is unverifiable in the field | Roadmap D items 1 to 3 first                                |
| `create-bunny` or the `@bunnyts` scope cannot be obtained            | `bun create bunny` needs another name                                       | Check before any public mention of the command              |
| Published benchmark table was measured by upstream on other hardware | A claim we cannot stand behind                                              | Already labelled on the docs page; replace with lab records |
| Upstream moves fast and has one maintainer                           | Security fixes arrive in commits that conflict textually                    | ADR 0002 procedure; weekly review                           |
| 55 components for one maintainer                                     | Vendor SDK churn in 20 or so integrations                                   | Tier the components: core-maintained versus best-effort     |
| Windows is the development machine and is untested in CI             | Regressions land unseen; local runs are red                                 | Roadmap D item 4                                            |
| One laptop is the whole lab                                          | Noisy numbers; no cross-hardware comparison                                 | Block design now; pinned agent later                        |

## H. Completed in this change

- `tools/lab/`: seeded statistics, a randomized block runner, and `EXP-0001`,
  with tests in `tools/__tests__/lab-stats.test.ts`.
- `docs/experiments/`: method, `EXP-0001` write-up, and its record.
- `docs/upstream.md`: the upstream ledger and porting procedure.
- ADR 0002 (upstream policy) and ADR 0003 (experiment method), both proposed.
- This assessment.

Not done, and not claimed: any integration with the self-hosted lab, any deployment or
publication, any fix to the Windows test failures, and a trial of the porting
procedure.

The plan for code quality tooling, Next.js, Tauri, and the workspace layout is
in [roadmap-toolchain-integrations.md](roadmap-toolchain-integrations.md).
