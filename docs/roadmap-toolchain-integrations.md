# Developer toolchain and application integrations

Extends [the December 2026 assessment](assessment-2026-12.md) with the plan for
code quality tooling, Next.js, Tauri desktop and mobile, and a workspace layout
that holds them together. Written 2026-12-27. Nothing in this document is
implemented unless the "Exists today" column says so; every platform claim
marked _unverified_ has to be confirmed by the validation plan in section 8
before it is documented as supported.

## What exists today

| Area                | Exists today                                                                                                                                                            |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lint, format, types | Bun 1.5's built-in `bun lint`, `bun fmt`, `bun check`, configured in `bunfig.toml`. No ESLint, Biome, Oxlint, or Prettier dependency                                    |
| Project diagnostics | `bunny doctor` (runtime, config, tsconfig, components, peer deps, registry), `bunny security` (body limit, JSON depth, timeouts, CSRF, MCP auth, auth rate limits)      |
| Architecture checks | `tools/native-only-check.ts` and a few repository tests. Nothing a user's project can run                                                                               |
| Codemods            | `tools/rebrand.ts`, a rule-based rename for porting upstream. No user-facing codemod                                                                                    |
| Typed client        | `createTypedClient<typeof router>()` (no codegen, types-only import), `bunny client` (generated `client.js` and `.d.ts`, `--result-types`), TanStack Query helpers, SSE |
| Contracts           | `openapi` plus Zod, Valibot, and ArkType adapters                                                                                                                       |
| Next.js             | `apps/website` is a Next.js app in this workspace. No template or guide for consuming an API                                                                            |
| Tauri               | Nothing                                                                                                                                                                 |
| Templates           | `bunny init`: `minimal`, `api`, `ai`, `production`. All backend-only                                                                                                    |

## 1. Developer toolchain architecture

Three layers, each usable without the next:

1. **Engines** are Bun's own: `bun lint`, `bun fmt`, `bun check`. BunnyTS does
   not ship or wrap another linter or formatter.
2. **BunnyTS knowledge** is data and plain modules: a lint plugin with
   framework rules, the checks behind `bunny doctor` and `bunny security`,
   and codemods. Each is a registry component or part of the CLI, versioned
   like everything else.
3. **One entry point for CI**: `bunny check` runs the layers a project has
   and returns one exit code and one JSON report.

| Command         | Decision                                                                                                                     |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `bunny check`   | **Build.** Orchestrates `bun lint`, `bun fmt --check`, `bun check`, `bunny security`, `bunny doctor`; `--json` for CI        |
| `bunny codemod` | **Build.** Lists and runs migrations; dry run by default                                                                     |
| `bunny doctor`  | **Extend.** Add dependency and configuration diagnostics listed in section 2                                                 |
| `bunny lint`    | **Do not build.** It would be `bun lint` under another name. `bunny init` writes the `[lint]` section and the plugin instead |
| `bunny format`  | **Do not build.** Same reason                                                                                                |

## 2. Static analysis and transformation strategy

### Evaluation

| Tool                    | Finding                                                                                                                                                                                               | Role                                          |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `bun lint` (Bun 1.5)    | Already the engine here. ESLint-compatible rule names, `--type-aware`, `--plugin` loads ESLint-format plugins. **Verified 2026-12-27:** a local plugin with a custom rule reported and failed the run | Engine                                        |
| ESLint                  | Its plugin format is the one `bun lint` loads, so rules written to it are portable. The ESLint runtime itself is not needed                                                                           | Rule format only                              |
| Biome                   | Linter and formatter in one binary; custom rules through GritQL plugins. Would replace an engine we already have and add a second configuration file                                                  | Not adopted                                   |
| Oxlint                  | Fast; JavaScript plugins reported as preview and type-aware mode as early, by third-party sources (_unverified_)                                                                                      | Not adopted                                   |
| Putout                  | Rule-per-transformation codemod engine with ESLint interop. Large dependency tree; not yet evaluated hands-on                                                                                         | Candidate for codemods, decided by experiment |
| TypeScript compiler API | Needed only where a transformation depends on types. Already present as a dev dependency                                                                                                              | Type-aware codemods                           |

### Rules

A lint plugin in ESLint format, distributed as the component `lint` and
referenced from `bunfig.toml`. First rules come straight from `AGENTS.md` and
from mistakes `bunny security` can only see at runtime:

- client address read from `X-Forwarded-For` instead of `clientIp()`;
- a non-`BunnyError` message placed in a response;
- string secrets compared with `===`;
- `Headers.forEach` plus `set()` on `Set-Cookie`;
- a route registered through two paths.

Projects add their own rules the same way, as a local plugin file. Rules that
have an unambiguous rewrite provide a fix; rules that could change behaviour
report only.

### Architecture validation

A declarative boundary file (which folders may import which) checked by a
lint rule, so it runs in editors and in CI through the same engine. The
repository's own `native-only` check becomes the first user of it.

### Dependency and configuration diagnostics (`bunny doctor`)

Unpinned or duplicated versions of a component's peer dependencies, `tsconfig`
options that break type inference of the client, a `[lint]` section that does
not load the plugin, environment variables declared by installed components
but absent from `defineEnv()`.

### Codemods

A codemod is a module exporting an identifier, the version range it migrates,
and a function from source text to source text or "no change". The runner
handles file discovery, dry run, diff output, and refusing to run on a dirty
git tree. Whether transformations are written against Putout, the TypeScript
API, or plain text is a per-codemod choice until `EXP-0005` compares them on
correctness and time over this repository.

`tools/rebrand.ts` is not moved: it runs on an upstream checkout, not on a
user's project.

## 3. Next.js integration design

Next.js stays optional and the API stays a separate deployable. The frontend
imports **types** from the backend and nothing else.

| Concern           | Design                                                                                                                                                                                             |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Client            | `createTypedClient<typeof router>()` with a types-only import inside one workspace; `bunny client` output committed or published when the repositories are separate                                |
| Shared contracts  | A `contracts` workspace package holding schemas used by both sides. It imports no server code                                                                                                      |
| Server-side calls | Server Components and Route Handlers call the API with a server transport that forwards the incoming cookie and a request id                                                                       |
| Browser calls     | Same-origin through a Next.js rewrite of `/api/*` to the API, so cookies stay first-party and no CORS is needed. Cross-origin is the documented alternative, with `cors` and credentialed requests |
| Authentication    | The API owns sessions. Next.js reads the session by calling the API, never by decoding the cookie itself                                                                                           |
| Environment       | `defineEnv()` on the API; a typed `API_URL` on the frontend, validated at build                                                                                                                    |
| Development       | One `bun run dev` starts both; the rewrite doubles as the development proxy                                                                                                                        |
| Errors            | `--result-types` client: failures are values with the API's problem shape, mapped to `error.tsx` and form state                                                                                    |
| Versioning        | The `client` package version follows the API; a breaking route change is a type error in the frontend before it is a runtime error                                                                 |

Deliverables: `apps/examples/next` (App Router, the rewrite, one authenticated
page, one form), tested by a script that builds it and exercises both call
paths; a docs page.

### Static export (needed for Tauri)

With `output: "export"` Next.js produces files only. These do **not** work and
the docs must say so: Server Actions, Route Handlers that read the request,
middleware, rewrites, redirects and headers from `next.config`, cookies or
headers read during render, incremental regeneration, draft mode, and the
default image optimizer. The rewrite-based same-origin design above therefore
does not apply inside Tauri; the client calls the API by absolute URL there.

## 4. Tauri desktop integration design

| Pattern | Shape                                                                                    | Use when                                |
| ------- | ---------------------------------------------------------------------------------------- | --------------------------------------- |
| A       | Webview calls a remote BunnyTS API over HTTPS                                            | The app is a client of a hosted service |
| B       | Tauri starts a BunnyTS server compiled with `bun build --compile` as a sidecar           | The app must work with no network       |
| C       | Rust commands for device capabilities, BunnyTS (remote or sidecar) for application logic | Native features are needed              |

Pattern B, the one with real engineering in it:

- **Runtime distribution**: the sidecar is one executable per target triple,
  listed under `bundle.externalBin`. Users do not install Bun.
- **Process lifecycle**: started in Tauri's setup hook, stopped on exit, and
  stopped if the parent dies. Graceful shutdown on Windows is an open question
  (signal tests fail there today) and is validated before B is called
  supported on Windows.
- **Local networking**: bind `127.0.0.1` on a port chosen by the OS and report
  it to the shell over stdout. Never a fixed port, never `0.0.0.0`.
- **Authentication**: the shell generates a random token per launch, passes it
  to the sidecar by environment, and injects it into the webview. Every
  request carries it; the sidecar rejects anything else. This is what stops
  another local process or a web page from using the API.
- **Secure communication**: loopback HTTP plus the token and a strict `Origin`
  check; the webview's CSP allows only that origin.
- **Offline-first**: SQLite through Bun in the sidecar, in the app data
  directory.
- **Updates**: the Tauri updater replaces the bundle, sidecar included. An
  installer issue about sidecars not being replaced on reinstall on Windows
  has been reported upstream (_unverified here_) and is part of validation.
- **Deep links and permissions**: Tauri plugins, declared in capabilities;
  the sidecar gets no capability of its own.
- **Signing**: the sidecar is a second binary to sign and, on macOS, notarize.

Frontend: a Vite template is the default for Tauri, because nothing in a
desktop shell needs a server renderer. A Next.js static-export template is
offered for teams sharing UI with a Next.js site, with the limits listed above.

## 5. Tauri mobile integration design

Bun has no Android or iOS build, and `bun build --compile` lists only Linux,
macOS, and Windows targets; Tauri sidecars are a desktop mechanism and mobile
sandboxes restrict spawning processes (_all three from documentation and
issue trackers, not yet tested here_). So:

- **Pattern B is not offered on mobile.**
- **Pattern A** is the default: remote API, token in the platform keystore
  through a Tauri plugin, deep links for OAuth return.
- **Pattern C** adds Rust or native plugins for device features.
- **Offline-first on mobile** is a client concern: a local store in the
  webview or a SQLite plugin, plus a sync protocol against the API. That is
  new design work and is not promised by this document.

## 6. Monorepo reference architecture

```text
apps/
  api/          BunnyTS backend                     required
  web/          Next.js frontend                    optional
  desktop/      Tauri shell + Vite UI               optional
  mobile/       Tauri mobile target of the same UI  optional
packages/
  contracts/    schemas and route types             required once there is a second app
  client/       typed client bound to the API       optional
  ui/           shared components                   optional
tooling/
  lint/         project rules and boundary file     optional
```

Bun workspaces, one lockfile. `bunny init` creates only `apps/api`; each
other piece is added by `bunny add --template <name>`, so no project carries
an integration it does not use. Dependencies point one way: apps depend on
packages, `contracts` depends on nothing in the workspace, and nothing
depends on `apps/api` except through types.

## 7. Compatibility matrix

Status on 2026-12-27. "Planned" means designed here and untested.

| Target                  | A: remote API | B: local sidecar            | C: native + API |
| ----------------------- | ------------- | --------------------------- | --------------- |
| Browser (Next.js, Vite) | Planned       | Not applicable              | Not applicable  |
| Tauri Windows           | Planned       | Planned; shutdown open      | Planned         |
| Tauri macOS             | Planned       | Planned; needs notarization | Planned         |
| Tauri Linux             | Planned       | Planned                     | Planned         |
| Tauri Android           | Planned       | Not offered                 | Planned         |
| Tauri iOS               | Planned       | Not offered                 | Planned         |

| BunnyTS itself | Linux         | macOS         | Windows                            |
| -------------- | ------------- | ------------- | ---------------------------------- |
| Test suite     | Passing in CI | Not run by CI | 21 failures being fixed separately |

macOS and iOS builds need Apple hardware, which the lab does not have. Until
it does, those cells can reach "builds in hosted CI" and no further.

## 8. Benchmarking and validation plan

Each row is an experiment under [the lab method](adr/0003-experiment-method.md)
or a pass/fail gate. Gates run in CI; experiments run on the lab machine.

| ID       | Question                                                                                             | Kind       |
| -------- | ---------------------------------------------------------------------------------------------------- | ---------- |
| EXP-0002 | Does the runner report no difference for an A/A comparison?                                          | Experiment |
| EXP-0003 | `GET /json` over HTTP: BunnyTS, Hono, Elysia, raw `Bun.serve()`                                      | Experiment |
| EXP-0004 | CLI cold start: `bunny --version`, `bunny doctor`, `bunny check`                                     | Experiment |
| EXP-0005 | Codemod engines: correctness on a fixture corpus, then time                                          | Experiment |
| EXP-0006 | Lint with and without the BunnyTS plugin, and with `--type-aware`                                    | Experiment |
| EXP-0007 | Type-check time of the typed client as routes grow (50, 200, 1000 routes)                            | Experiment |
| EXP-0008 | Workspace install and build time as apps are added                                                   | Experiment |
| EXP-0009 | Desktop pattern B: time to first response, resident memory, bundle size                              | Experiment |
| GATE-01  | Generated and inferred clients agree with the server on a fixture router                             | CI gate    |
| GATE-02  | `apps/examples/next` builds, and both call paths return the expected data                            | CI gate    |
| GATE-03  | The static export builds and contains no server-only feature                                         | CI gate    |
| GATE-04  | Sidecar starts, answers with the token, refuses without it, exits with the shell, on each desktop OS | CI gate    |
| GATE-05  | Android build produces an installable package and reaches the API in an emulator                     | CI gate    |

## 9. Implementation milestones

Ordered by what each unlocks. A milestone is done when its gate is in CI.

| Milestone | Content                                                    | Done when                                                           |
| --------- | ---------------------------------------------------------- | ------------------------------------------------------------------- |
| T1        | `bunny check`; `lint` component with the first five rules  | Rules have tests; `bunny check --json` runs in this repository's CI |
| T2        | Client correctness gate; `contracts` convention documented | GATE-01                                                             |
| T3        | `apps/examples/next`, template, docs page                  | GATE-02                                                             |
| T4        | `bunny codemod` runner and the first real migration        | EXP-0005 decided the engine                                         |
| T5        | Tauri desktop pattern A template (Vite)                    | Builds on three OSes                                                |
| T6        | Tauri desktop pattern B                                    | GATE-04                                                             |
| T7        | Next.js static export in Tauri                             | GATE-03                                                             |
| T8        | Tauri mobile pattern A, Android first                      | GATE-05                                                             |
| T9        | Boundary file and architecture rule; `doctor` additions    | Used by this repository                                             |

T1 to T3 depend on nothing outside this repository. T5 onward need Rust and
platform toolchains on the build machines, and T6 needs the Windows shutdown
question answered. None of this starts before the first release in
[the assessment's roadmap](assessment-2026-12.md): templates nobody can
install are not a deliverable.
