# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Akasha:** `apps/akasha`, a program that finds TypeScript and JavaScript functions that may be written better, generates alternatives with seven rules and a search, compares each with the original on generated inputs, measures the ones it cannot refute in randomized blocks, and proposes the change as a diff. A person approves it before it is written, and it can be rolled back. Candidates may also be Blood, Rust or C: as a program, a C library or WebAssembly. Early, not on npm, and independent of BunnyTS and Warren. Docs at `/docs/akasha`
- **Akasha in Bunny Warren:** `apps/warren-akasha`, a worker that runs Akasha's analyses and experiments as Warren tasks. A proposed change becomes a task that holds the diff and waits for a person; the worker writes the file only if Warren says that a person decided on that task and the diff is the one Akasha would apply. Off by default, per project. Docs at `/docs/akasha/warren`
- **Akasha Lab:** the website has `/akasha`, in six languages: six recorded experiments to explore, with the code and its candidates, the syntax tree, the measurements, the same function in Rust, C and Blood, and the steps of a refactoring. An input can be tried on the original and a candidate in the browser. `apps/akasha/scripts/record-lab.ts` records the data, and a test runs the experiments again and compares everything but the times
- **`@bunnyts/client`:** `authTransport()` adds a bearer token to each request and, after a `401`, renews it once for the requests refused together. It stores nothing, so the tokens can live in a phone's Keychain or Keystore.
- **Expo example:** `apps/examples/expo` and its API, with tokens in `expo-secure-store`, token renewal, TanStack Query, an upload, a stream, and a WebSocket, on screens built with HeroUI Native. `bun run test:expo` checks its types and runs its self-test on Bun; `--android` and `--ios` run it on a device. The self-test passes on an Android emulator (API 35). It also passes on an iOS simulator. No physical phone has run it.
- **`@bunnyts/langchain`:** `agentRoutes()` serves a LangChain agent, graph, or chain as a JSON route and a streaming one, and stops the model when the client leaves or time runs out. `tokenBudget()` limits tokens (or money, with your prices) per user, agent, or workflow. `routeTools()` gives an agent the routes that have `meta.mcp` as tools, called as the request's user. Tested with fake models, and by hand with a local Ollama model through the agent example's `test/live.test.ts`.
- **`@bunnyts/langgraph`:** `graphRoutes()` serves a LangGraph graph with a thread per user conversation: run, stream, read state, answer an interrupt, delete. `bunSqliteSaver()` keeps threads in SQLite on Bun.
- **`@bunnyts/langsmith`:** traces LangChain runs in LangSmith where you pass `runConfig()`, with secrets masked, and `content: "none"` to send no prompts. Tested against a local stand-in, not LangSmith itself. `langsmithEnv()` in `@bunnyts/env`.
- **`@bunnyts/client`:** `subscribe()` takes `method`, a JSON `body`, and `headers` as a function, so it can read a stream that starts with a `POST`.
- **Agent example:** `apps/examples/agent`, a support agent with an API route as its tool, a refund that waits for approval, threads in SQLite, and a budget per user. Runs with no API key. A test you run by hand sends its traces to a self-hosted Langfuse.
- **Website:** a Warren section in the docs (`/docs/warren`): what Bunny Warren is, how it works, compute and where Blood fits, and a live view. With a Warren running on the reader's machine and this site's origin in its `WARREN_CORS_ORIGINS`, the top of the page becomes a panel that shows a project as things happen; otherwise the page says whether nothing answered or the origin is not listed. The token goes from the browser to that Warren only
- **Bunny Warren (breaking):** people and agents must link a GitHub account before they can do anything. An actor presents a GitHub token once (`POST /v1/actors/:id/github`, or `bun run github:link` with `WARREN_TOKEN` and `GITHUB_TOKEN` set); Warren asks GitHub whose it is, stores the login and id, and does not store the token. Workers and services are not asked. `WARREN_GITHUB_IDENTITY=optional` keeps the old behaviour. Also new: `GET /v1/me`, the account in the member list, an optional `session` on a task, the worker connection on `warren.task.leased`, and a project's repository (`PUT /v1/projects/:id/repository`)
- **Bunny Warren panel:** each task shows who created it with their GitHub picture and login, the session it came from and the worker connection that took it; pressing the picture opens that member's part in the project, with a link to their commits when the project names a repository
- **Bunny Warren (breaking):** the API listens on port `2999` by default, and the panel on `2998`; they were `7500` and `2999`. `warren-watch`, `github:link`, the panel and the docs' live view look for the API on `2999`. Set `WARREN_HTTP_PORT=7500` to keep the old port, and list `http://127.0.0.1:2998` in `WARREN_CORS_ORIGINS` for the panel
- **Bunny Warren panel:** `apps/warren-panel`, a web view of one project served on `127.0.0.1:2998`: tasks, workers and events as they happen, approval and rejection of proposed tasks, cancellation, and messages to everyone, to members chosen from a list, or about a task. Built with HeroUI v3 Pro, so installing it needs a HeroUI Pro licence
- **Bunny Warren:** a person can send a message to a project, a member or a task with `POST /v1/projects/:id/interventions`. It is stored as a `warren.intervention.message` event that only a human actor can cause
- **Bunny Warren:** `GET /v1/projects/:id/members` lists the id, kind, name and role of a project's members, for any member
- **Bunny Warren:** browser pages can call the API when their exact origin is listed in `WARREN_CORS_ORIGINS`. Empty by default, which sends no CORS header as before; `*` and non-TLS origins other than this machine are refused at start
- **Website:** the landing page's backdrop images are served resized and as AVIF or WebP through `next/image`, the hero's is preloaded, and each is fetched once; the backdrop draws at a capped resolution and at half rate while idle. The header shows GitHub's mark, with its name on hover, and each language has its flag.
- **Website:** the landing page is published in Brazilian Portuguese (`/pt-br`), European Portuguese (`/pt`), Simplified Chinese (`/zh-cn`), Russian (`/ru`) and Hindi (`/hi`) as well as English, with a language button in the header and `hreflang` links between them. See [Website languages](docs/website-languages.md).
- **Website:** the landing page is rebuilt as one scroll narrative: a full-screen image canvas that morphs between chapters, pinned sections for the benchmarks, the first-API walkthrough and the package catalog, and a red accent. The header and footer are restyled and shared with the docs, which now show the footer too. The backdrop reacts to the pointer. Built with GSAP, Lenis and HeroUI v3. The motion always runs; the "Reduce motion" control in the footer turns it off.
- **Experiments:** CPU per request, tail latency, random traffic, and the cost of a compiled app, against `Bun.serve()`, Hono, Elysia, and Fastify. The benchmark page and the README now say what was measured on BunnyTS and what on Hyper before the fork.
- **CI:** a pull request fails when it makes the core clearly slower (`bun run bench:regression`). `tools/` is type-checked too, and the benchmark scripts read memory on Windows, where they reported 0.
- **`bunny update`:** reports the peer packages an update needs that `package.json` doesn't list and offers to install them (`--install` does it without asking), lists components pulled in or bumped as dependencies, and adds new keys to `.env.local`. `--json` carries the same as `added`, `missingPeerDeps` and `envVars`.
- **`@bunnyts/core`:** `defer(task)` in a handler's context runs `task` after the response is produced, so an audit log, a webhook or a metric doesn't make the client wait. Tasks run in the order queued, at most 64 a request; one that throws is logged and the rest still run, and they run when the handler fails too. `close()` and `dispose()` wait up to 10 seconds for the ones still running.
- **Website:** the docs and the lessons are published in Brazilian Portuguese (`/pt-br`), Portuguese (`/pt`), Simplified Chinese (`/zh-cn`), Russian (`/ru`) and Hindi (`/hi`) as well as English, with a language menu, search, `.md` pages, `hreflang` and sitemap entries per language. A page whose translation is missing or older than the English text says so. `bun tools/check-translations.ts` checks that a translation changed prose only.
- **`@bunnyts/core`:** `.mount(prefix, handler)` serves a Fetch handler — a function or an object with `fetch`, such as a Hono app or GraphQL Yoga — under a prefix, behind the app's middleware, `.derive()`, body limit, timeout, error handling and security headers. The handler gets `X-Forwarded-For` rewritten to the address `clientIp()` found, unless you set `trustForwardedHeaders`. `.all(path, handler)` registers one handler on every method.
- **Bunny Warren context selection:** `selectContext` and `repositoryTools` in `bunny-warren-langgraph` take an optional `content` search for words of a question that are in no declared name and no path. `contentSearch` in `bunny-warren-compute` provides one over `code.search`. Warren still stores no file contents. See `apps/warren-langgraph/README.md`.
- **Bunny Warren repository index:** `GET .../repositories/:rid/files` takes `contains`, plain text matched anywhere in a path whatever the case. The indexer resolves path aliases from the nearest `tsconfig.json` or `jsconfig.json` (`paths`, `baseUrl`; `extends` is not followed), and context selection in `bunny-warren-langgraph` also matches the words of a question against file paths. See `apps/warren/docs/repository.md`.
- **Bunny Warren compute worker:** three capabilities next to `content.hash`, on the TypeScript backend: `filesystem.scan` lists the files below a root in stable pages (through git in a work tree, so `.gitignore` is honoured), `code.search` finds literal or regular-expression matches line by line, and `repository.diff` reports what differs between a commit and the work tree. Every result stays inside `maxResults` and `maxOutputBytes` and says when it was cut. No native backend implements them yet. [Reference](apps/warren/docs/compute.md).
- **Bunny Warren compute worker:** `content.hash` and `code.search` keep up to 16 files open at once on the TypeScript backend. On a repository of about 1,270 files, hashing 1,000 files went from about 177 ms to about 41 ms and a search of the whole tree from about 167 ms to about 59 ms. Results are unchanged: same order, counts, truncation and refusals. Memory is bounded at 4 MiB of file contents for hashing and 16 MiB for searching. [Measurement](apps/warren/docs/experiments/E9-compute-backends.md#with-several-files-open-at-once).
- **`bunny init`:** `--offline` installs the template's components from the copy bundled with the CLI and does not ask the registry, as `bunny add --offline` does.
- **`@bunnyts/client` on Node.js:** `bun run build:client` builds the client into JavaScript and declarations, and `bun run test:node` installs that build with npm into an empty project and runs it on Node.js against a real server: typed calls, headers read per request, errors, cancelling, a file upload, server-sent events, and TanStack Query options. CI runs it on Node.js 22 and 24. `fetchTransport` no longer throws where `ReadableStream` doesn't exist.
- **`bunny init` (BREAKING):** refuses a second argument, as in `bunny init my-app --template api`, which used to ignore the name and write into the current folder. Use `--dir my-app`.
- **`next-heroui` template:** `bunny init next-heroui` (or `bunx create-bunnyts my-app --template next-heroui`) creates the `next` app with its pages built from HeroUI v3 components and Tailwind CSS v4.
- **`create-bunny`:** `bun create bunny` does the same as `bun create bunnyts`.
- **`bunny init`:** in a project that already has a `package.json`, the next steps tell you to install `@bunnyts/cli` when it's missing.
- **`bunny bench`:** reports a 95% interval around p50 and p95, and the status of the measured route. It warns when that route answers with an error.
- **Desktop:** `bunny init desktop` creates a Tauri app with its API inside, for Windows, Linux, and macOS. The API answers only the app's own window and ends with it. `build:remote` uses an API on your server instead. `bunny init desktop-next` has a page exported from Next.js. [Guide](https://bunnyts.bonafe.org/docs/desktop).
- **`bunny/import-boundaries`:** a lint rule for which folders may import which, with exceptions and type-only imports.
- **`bunny doctor`:** finds peers with a wrong version, installed twice, or with an open range; `tsconfig.json` options that make inferred types unreliable; a `lint` component that `bunfig.toml` doesn't load; and component variables missing from your env schema.
- **`bunny codemod`:** rewrites your code for a breaking change. The first one, `hyper-to-bunny`, moves a Hyper app over. `--dry-run` previews it, and it refuses to run over uncommitted work.
- **Next.js:** `bunny init next` creates an API and a Next.js app typed from it, with sessions, CSRF protection, and shared schemas. `bunny add --template next` adds the same layout to an existing app and keeps your files. [Guide](https://bunnyts.bonafe.org/docs/nextjs).
- **`@bunnyts/session`:** `bunny add session` writes a random `SESSION_SECRET` to `.env.local`.
- **`bunny check`:** runs `bun lint`, `bun fmt --check`, `bun check`, `bunny security`, and `bunny doctor` together with one exit code. `--fix`, `--skip <steps>`, and `--json`.
- **`@bunnyts/lint`:** five rules for `bun lint`: `client-ip`, `no-error-leak`, `no-secret-fallback`, `preserve-set-cookie`, and `timing-safe-secret`. `bunny init` installs it and writes a `bunfig.toml` that turns the rules on.
- **Public API record:** `docs/api/` lists every export of `core` and `client`, and every CLI command, flag, and project file key. A test fails when it's out of date; `bun run api:update` rewrites it and lists what broke.
- **[Support policy](docs/support-policy.md):** what is public API, how breaking changes and deprecations are announced, and which platforms are tested.
- **`@bunnyts/client`:** added `createTypedClient<typeof router>(transport, routes)`, a client whose inputs and results are inferred from a `.router()` tree with no codegen — params from the path, query/body/headers from the route's schemas, and the result from the handler's 2xx `ok()` / `created()` bodies as JSON. `toRouteTable(router)` reduces a router to each route's method and path (leaving `internal` routes out), so a browser bundle imports only the server's types.
- **`@bunnyts/effect`:** added `routePolicy({ retry, attemptTimeout, timeout })`, a middleware that retries a failing handler on an Effect `Schedule` and bounds each attempt and the whole request. Retries are capped (3 by default), limited to `GET` / `HEAD` / `OPTIONS` unless `retry.methods` says otherwise, and skip failures that state a status below 500.
- **`@bunnyts/effect-otel` (new):** exports Effect spans (`Effect.withSpan`, `Effect.fn`) through your OpenTelemetry tracer. `effectOtel({ tracer })` after `otel({ tracer })` nests them under the request's server span; `otelTracer(tracer)` / `otelTracerLayer(tracer)` do the same outside a request.
- **`@bunnyts/client-effect` (new):** an Effect client typed from `typeof router`. `createEffectClient<typeof router>(transport, routes)` returns `Effect<Result, ApiError | TransportError>` per route: `error.is(status)` narrows an `ApiError`'s body to what the handler declares with a typed response such as `notFound(body)`, and interrupting the Effect aborts the request.
- **`@bunnyts/client`:** every method of `createTypedClient` has a `.safe()` twin that resolves to `{ ok: true, data }` or `{ ok: false, error }` where the plain call rejects. `error` is a `ClientError` with `status`, `code` and the decoded `body`, and `error.is(404)` narrows the body to what the handler declares with a typed response such as `notFound(body)`. A request that gets no answer still rejects.
- **`@bunnyts/client`:** exported the building blocks a custom client needs — `mapRouteTree`, `toTransportRequest`, `requestUrl`, `extractError`, and the `ClientFailure` / `RouteTypes` / `RouteCallInput` types.
- **`@bunnyts/effect`:** `effectRoute` now records its handler's result and the classes named in `.fails()` in the route's type, so `createTypedClient` and `createEffectClient` type results and failures end to end with an Effect server. `TaggedHttpError(...)` classes expose their `contract` status (and code, when given) as literal types; new `HandlerSuccess`, `HttpErrorBody` and `FailureResponse` types.
- **`@bunnyts/effect`:** added `fails` — `{ fails: [UserNotFound, Forbidden] }` on verb routes and `.fails(...)` on `effectRoute` — which projects each `TaggedHttpError` class's default status and code into the route's `throws` and `errors`, so OpenAPI, the client manifest and `bunny client` describe the typed errors a route can fail with. Classes made by `TaggedHttpError(...)` now expose a static `contract` (`{ tag, status, code }`), and `projectErrors()` returns the schemas for building a contract by hand.
- **`tools/lab/`:** randomized block experiments with seeded order, raw samples, and bootstrap confidence intervals, recorded under `docs/experiments/` (ADR 0003). `EXP-0001` measures the per-request cost of the default security settings.
- **Docs:** `docs/upstream.md` (upstream ledger and porting procedure, ADR 0002) and `docs/assessment-2026-12.md` (state of the project and roadmap), `docs/roadmap-toolchain-integrations.md` (toolchain, Next.js, and Tauri plan), and ADR 0004 (versions restart at 0.x).
- **`tools/rebrand.ts`:** the rule-based codemod that maps upstream Hyper names to BunnyTS names, kept so upstream changes can be brought over mechanically.
- **Website:** on a translated landing page, links to the docs go to the docs in the same language.

### Changed

- **`@bunnyts/client` (BREAKING):** the root entry no longer exports `generateClient` and `CodegenOptions` (import them from `@bunnyts/client/codegen`) or core's `InferRouterCtx`, `InferRouterInputs`, and `InferRouterOutputs` (import them from `@bunnyts/core`). The root entry now imports nothing from core, so it builds into a package that any runtime can install (ADR 0007).
- **`bunny update` (BREAKING for scripts):** exits with `2` when every component named isn't installed, and with `1` when one couldn't be fetched. Both used to exit with `0`.
- **`bunny add`:** asks to install only the peer packages `package.json` doesn't list yet.
- **`@bunnyts/core` (BREAKING):** a route's `meta.headers` win over the same header set through `ctx.responseHeaders` in the handler, on every path. Without a plugin hook the handler's value used to win; with one, the route's did.
- **`@bunnyts/core`:** `request.before` receives the matched `params` and may return a `Response`. That answers the request before the body is read or a schema is checked; the handler, the `before` hooks after it and the `after` hooks do not run, and the response still gets the route's and the security headers.
- **`@bunnyts/core` (BREAKING):** `.listen()` on a server that is already listening throws. It used to start a second server that `close()` could not stop.
- **Website:** code examples in the docs and lessons use single quotes, semicolons, no space inside braces and no trailing commas. `apps/website/content/bunfig.toml` holds that style, and `bun run fmt` applies it to the MDX there.
- **`bunny routes --json` (BREAKING):** prints an object with a `schema` number and the app's `routes`, and no longer a bare array. Each route also says what it validates, which statuses and errors it declares, and its keys in a typed client. The shape is now covered by the support policy, with a [JSON Schema](https://bunnyts.bonafe.org/schema/routes.json).
- **Generated client (BREAKING):** a route registered with `.router({ notes: { get } })` is now `api.notes.get`, as in the inferred client, and no longer `api.getNotesById`. Set `meta.name` to choose another name.
- **BunnyTS (BREAKING):** the project is now BunnyTS, an independent fork of [Hyper](https://github.com/pontusab/hyper). What came from Hyper is listed apart below, and with the versions before this one, under Hyper's names. Every public name changed: `@hyper/*` → `@bunnyts/*`, `@usehyper/cli` → `@bunnyts/cli`, `create-hyper` → `create-bunnyts`, the `hyper` binary → `bunny`, `hyper.config.json` / `hyper.lock.json` → `bunny.config.json` / `bunny.lock.json`, `src/hyper` → `src/bunny`, `.hyper/` → `.bunny/`, `Hyper*` identifiers → `Bunny*`, `HYPER_*` environment variables → `BUNNY_*`, and the registry and docs moved from `hyperjs.ai` to `bunnyts.bonafe.org`. Default cookie names (`bunny.sid`, `bunny.oauth`), store table names (`bunny_sessions`, `bunny_cache`, `bunny_rl`, `bunny_idempotency`), and the dev MCP path (`/.bunny/mcp`) changed with them. See `apps/website/content/docs/migrating-from-hyper.mdx`.
- **Versions (BREAKING):** every package, component, and the CLI restart at `0.1.0` (ADR 0004). Version numbers in the entries that predate the fork are Hyper's.
- **`@bunnyts/cli`:** new terminal banner (block capitals, white and red, no gradient).
- **`bunny compress`:** compresses sixteen files at a time, with the encoders off the main thread. It writes the same bytes and reports the same totals; with several symlinked compressed copies, the one refused is still the first in directory order. On one Windows laptop, 90 files nothing had opened yet (2.4 MB, copied in as a stand-in for a build) took 0.39 s where they took 1.92 s ([PERF-0004](docs/performance.md)).
- **Bunny Warren compute worker:** `filesystem.scan`, `repository.diff`, and `code.search` when it lists the root, ask git the questions that do not depend on each other at once. Results, limits and refusals are unchanged. On one Windows laptop a listing of 1276 files took 27 ms where it took 40 ms, and a diff 57 ms where it took 84 ms; a listing of a root that is not a work tree takes 2 ms longer ([PERF-0002, PERF-0003](docs/performance.md)).
- **Docs:** a new shell for the documentation. Guides and package reference are two sidebars, and packages are grouped by the same categories as `bunny list`. Pages gain breadcrumbs, a reading-progress line, "On this page" on small screens, related-page links (`related:` in frontmatter, also in the `.md` twin), and a bottom-sheet navigation on phones. Code blocks are highlighted on the server with Shiki, and a fence can mark lines with `{2,4-5}`. "Copy Markdown" fetches the page's `.md` on demand, so pages no longer carry their Markdown twice. In `/llms.txt`, package sections are now named by category (`## Packages: Auth & Security`). No URL changed.
- **Docs:** `docs/performance.md` records the first full performance pass: three places changed, five timed and left as they are, each with its numbers.
- **Lessons that follow your setup:** [`/learn`](https://bunnyts.bonafe.org/learn) opens with five questions: whether Bun is installed, your shell (macOS/Linux or Windows PowerShell), the project name, the port and where you will deploy. The answers stay in the browser and change the lessons: commands are written for your shell (`curl.exe`, `$env:PORT`), use your project name and port, the install step appears only if you need it, the checkpoints match, and the last lesson points to your host's guide. The Markdown form of a lesson shows the default command and its PowerShell form.
- **Code in GitHub's colors:** code on the website is highlighted with GitHub's default themes (`github-dark-default`, `github-light-default`) in the docs, the lessons and the playground editor, in both site themes. `docs/brand.md` records it as the exception to the red accent.
- **Docs link check:** `apps/website/test/links.test.ts` fails when an internal link or heading anchor in a guide, package page or lesson leads nowhere, when an MDX file is missing from the navigation, or when the Explorer, a playground template or the sitemap points at a page that does not exist. The docs platform turns transitions off under `prefers-reduced-motion`.
- **Docs for agents:** the hosted MCP server at `/mcp` now serves the documentation as well as the registry: `searchDocs`, `getDoc` and `listDocs` cover every guide, package page and lesson. `initialize` answers with a `protocolVersion`, and `notifications/initialized` and `ping` are accepted, so strict MCP clients connect. [`/docs/index.json`](https://bunnyts.bonafe.org/docs/index.json) lists every page with its headings, Markdown URL and the `@bunnyts/core` version. Lessons are in `llms.txt` and `llms-full.txt` and available as Markdown (`/learn/<track>/<lesson>.md`, `/learn.md`), with the exercise, its checks and a solution. An unexpected error in `/mcp` is now answered as `internal error` instead of with its message. The `agent-rules` `AGENTS.md` names the new tools.
- **Learning Center:** [`/learn`](https://bunnyts.bonafe.org/learn) has nine lessons in three tracks: routes and responses, validation, context and middleware, errors, testing, OpenAPI, and building for production. Six run in the browser: you edit the code, and Check sends the lesson's requests to it on the real `@bunnyts/core` and says what each one answered. Three are steps for your own machine, with checkpoints you tick yourself. Progress is kept in the browser. `bunny learn [track | lesson]` in the command palette opens one.
- **Playground:** [`/playground`](https://bunnyts.bonafe.org/playground) runs a BunnyTS app in the browser. Edit one or more files, build a request, and read the response, headers and console. It is the real `@bunnyts/core` in a worker inside a sandboxed frame with no network and no access to the site; nothing runs on the server. Five templates, share links that hold the project in the address, a zip download with the commands to run it with Bun, and `bunny play [template]` in the command palette. `.listen()`, WebSockets, files and databases still need Bun.
- **Architecture Explorer:** [`/explorer`](https://bunnyts.bonafe.org/explorer) draws every package and what it imports, generated from the registry, and the request lifecycle stage by stage. Selecting a node shows its dependencies, dependents, env variables, bundle size, source files and links to its docs and source. Search, filter by category, and `bunny explore [package | lifecycle]` in the command palette. A test fails when a lifecycle stage names a function that core no longer has.
- **Docs search:** a command palette on every docs page (Ctrl/Cmd+K, or `/`) searches all guides and packages down to the heading, with typo tolerance, and deep-links to the section. It also takes commands: `bunny docs <query>`, `bunny explain <topic>`, `bunny add <package>` and `bunny packages`. The index is `/search-index.json`, built from the same MDX as the pages and downloaded on first use.
- **Website:** new identity — grid-drawn wordmark and a white rabbit mark with a red eye, black/white/red palette (`docs/brand.md`), static hero, generated social cards at `/og/<slug>`. Removed the upstream project's sponsor lists, author links, and recorded hero video.

### Security

- **`@bunnyts/core` `validateResponses()` (BREAKING):** an error a handler returns as a `Response` is checked against the route's `.throws()` schema for its status. A field the schema strips was sent, and a body that did not match was too; it now answers a generic `500` unless `mode` is `"log"`. Errors a handler throws are not checked, as before.
- **`@bunnyts/core` (BREAKING):** a `rawBody` route on `GET`, `HEAD` or `OPTIONS` had no body limit: its handler could read a body of any size. Declared on the app (`app.options(path, { rawBody: true }, handler)`), it now gets the same limit as other methods. Set through `route.get(path).rawBody()` or a group's `meta`, where there is no body reader to count the bytes, the app refuses to start.
- **`@bunnyts/core` static routes (BREAKING for `app.routes`):** a `staticJson()` / `staticResponse()` route, or `.get(path, "text")`, skipped `.derive()` under `.listen()`, so auth written there didn't run, and it accepted `?_method=` and `X-HTTP-Method-Override`. Both now behave as in `app.fetch()`. With the default security settings `app.routes[path].GET` is a handler and no longer a `Response`; it is a `Response` only with `rejectMethodOverride: false` and `hstsEnv: false`.
- **`@bunnyts/core` form bodies (BREAKING):** a URL-encoded or multipart body with more than 1,000 fields is refused with `400 too_many_form_fields`. A `__proto__`, `constructor`, or `prototype` field in a URL-encoded body is refused with `400 prototype_pollution_rejected`; it used to be dropped (it still is with `rejectProtoKeys: false`). A repeated URL-encoded key is an array of its values, and no longer only the last one. A route with a `body` schema gets a multipart body as a plain object, not a `FormData`; without a schema nothing changes. `formDataToObject()` does the same conversion by hand. Only the media type selects the parser, so `multipart/form-data-x` is no longer read as a form.
- **`@bunnyts/core` body limit:** `bodyLimitBytes` counts the bytes read. A `Request` given to `app.fetch()` with a `Content-Length` smaller than its stream was buffered whole before the `413` (JSON, text and form bodies), and passed a `rawBody` route unlimited.
- **`@bunnyts/core`:** `Server` in a route's `meta.headers` is no longer sent.

### Fixed

- **`@bunnyts/client`:** `subscribe()` stops at once when its `signal` aborts. It used to hand over the events that had arrived together with the last one.
- **`@bunnyts/core`, `@bunnyts/mcp`:** no module builds a `Map`, `Set` or `WeakMap` when it is loaded; they are made on first use, as `"sideEffects": false` says.
- **`@bunnyts/openapi`:** a wildcard route such as `/files/*` is described as `/files/{wildcard}` with a path parameter, and a `204` or `304` response declares no content. Both made the document invalid or wrong for tools that read it.
- **`@bunnyts/core`:** a route's `meta.headers` are sent on its error responses too (a thrown `BunnyError`, a failed validation, invalid JSON, a body over the limit), and when `security.headers` is `false`. A route declared with `cache-control: no-store` answered its errors without it.
- **`@bunnyts/core`:** `dispose()` closes plugins that own a resource when the app never booted, and after a boot that failed. A failed boot no longer disposes a plugin that has no boot hook, which a later successful retry went on using. `ready()` after `dispose()` rejects.
- **`@bunnyts/core`:** `dispose()` or `close()` called while an earlier call is still running waits for the same teardown. It resolved at once, so a process could exit before its plugins had closed.
- **`@bunnyts/core`:** `.listen()` after `close()` builds and boots the app again. It served from the app `close()` had disposed.
- **`@bunnyts/core`:** `request.onError` sees what earlier `derive()` calls added to `ctx` when a later one throws.
- **`@bunnyts/core`:** a port that cannot be bound after an asynchronous boot fails the start with `bunny: startup failed`, not an unhandled rejection. Two plugins that both return `wrapScope` from `loadEnv()` are both applied.
- **`@bunnyts/core`:** `limitBody()`, and so a `rawBody` route, reads nothing from the client until the handler reads the body. A `413` no longer waits for the body's source to finish cancelling.
- **`@bunnyts/effect`:** `.use(evlog())`, or any other context extension, on an Effect app applies the extension. It was run as middleware and every request answered `500`. An `onError` that throws after an asynchronous step answers `500`; the request used to never answer.
- **`@bunnyts/evlog`:** an `EvlogError` that reaches the plugin wrapped as the cause of a `500 internal_error` (an Effect failure, `asBunnyError()`) answers with its own status.
- **`bunny test`:** tests that call `.listen()` no longer find it switched off. Loading your app left `BUNNY_SKIP_LISTEN` set, and the `bun test` process inherited it. The same applied to any command that loads the app.
- **`@bunnyts/core`:** `decorate()` and `derive()` on a mounted sub-app keep Symbol keys, as they do on the root app.
- **`@bunnyts/core`:** an async `body` schema that fails answers `400 validation_failed`, and an error thrown by the handler after it keeps its status. Both were unhandled rejections.
- **`bunny init`:** uses the registry in `BUNNY_REGISTRY_URL`, as the other commands do. It always asked the default one.
- **Tests:** a `dev-mcp` test failed about once in a few hundred runs, when the request's random id happened to contain the three letters it used as a secret.
- **CI:** the fuzz job ran no tests, because its script looked for a file name that doesn't exist and the error was discarded. It runs the corpus now and fails when a case does.
- **Templates:** `bun run typecheck` in a new app now runs the type checker. It ran the app's `check` script, and so all of `bunny check`.
- **Examples:** a fresh `bun install` no longer rewrites the install times in `apps/examples/*/bunny.lock.json`.
- **`@bunnyts/cache`, `@bunnyts/rate-limit`, `@bunnyts/idempotency`, `@bunnyts/session`:** the SQLite stores' `close()` (and `[Symbol.dispose]` / `[Symbol.asyncDispose]`) now finalizes their prepared statements first. Before, the database file stayed open until the next garbage collection, which on Windows meant it could not be deleted or replaced after closing.
- **`create-bunnyts`:** a target under an existing file (`existing-file/sub`) is refused with the same `cannot access` message on Windows as elsewhere.
- **Tests and CI:** `bun test` passes on Windows, and CI runs it on `windows-latest`. Tests that need a symlink skip that part when the user may not create one; three cross-process signal tests and one raw pseudo-terminal test are skipped on Windows. The deploy guide says what graceful shutdown cannot do there.

### From Hyper, before the fork

Changes that Hyper hadn't released when BunnyTS was forked. They keep Hyper's names.

#### Added

- **`@hyper/core` & `@hyper/effect`:** added `app.ready()` (rejects with the original boot error for `export default` and tests) and `startup: "strict" | "retry"` on `new Hyper()` / `.listen()` — `"strict"` (default) boots `defineEnv()`, `.decorate()`, and plugin `build()` hooks before opening the port (synchronously for sync schemas/plugins, failing fast without opening the port on error); `"retry"` opens the port immediately, retries in the background with 1s–30s exponential backoff, and answers `503 Service Unavailable` with `Retry-After` (including on static routes under `.listen()`) until ready ([#56](https://github.com/pontusab/hyper/issues/56)).
- **`@hyper/core`:** added typed per-route `.derive()` on `RouteBuilder` (runs in `.use()` registration order, tagged with `@hyper/core:derive`, merges onto per-request `ctx`) and exposed `responseHeaders: Headers` on `HandlerCtx`.
- **`@hyper/core`:** added composable, tree-shakeable `validateResponses({ mode?: "throw" | "log" })` plugin (`0 B` when unused) that validates and sanitizes handler outputs against `.responses()` Standard Schemas, stripping undeclared fields and failing closed with a generic `500` without logging raw payloads.

#### Changed

- **`@hyper/otel` (BREAKING):** `otel()` now defaults `acceptTraceparent` to `false` (and `traceHeaders()` no longer forwards untrusted inbound `traceparent`/`tracestate` headers without an active span unless `otel({ acceptTraceparent: true })` ran or `{ trustIncoming: true }` is passed), preventing unauthenticated clients from suppressing tracing (`-00`) or forcing 100% sampling (`-01`) on public APIs.
- **`@hyper/core`:** optimized hot-path dispatch, memory footprint, and default-security overhead without weakening defaults — added an allocation-free iterative fast path + single-pass miss detection to `Router` (`walk()`), stackless prebaked 404 responses in `noRouteResponse()`, inline sync string/plain-object responses with native prebaked-`Headers` cloning for `responseHeaders`/`cookies()` in `finishOutput()`, 7-field 64-byte JSC-cell `RequestContext` storing `responseHeaders` directly without a `LazyRequestExtras` wrapper, fused single-Promise `settle()` for async request timeouts, zero-allocation `applyDefaultHeadersDirect()`, single-pass `assertSafeJson()` depth + prototype-key validation, single-pass ASCII `parseStrictContentLength()`, closure-free `parseQueryFromRawUrl()`, and single-Promise `fastJsonPost()` in `app.fetch()`.

#### Fixed

- **`@usehyper/cli`:** reconciled obsolete component files across `hyper update`, `hyper add`, `hyper diff`, `hyper remove`, and `hyper doctor` ([#55](https://github.com/pontusab/hyper/issues/55)) — `applyComponents()` now computes final whole-lock ownership before touching disk, deletes unmodified exclusively-owned obsolete files via non-recursive `unlink()`, prunes empty subdirectories strictly inside `baseDir` via `rmdir()`, preserves files moved between or shared by components, handles macOS case-only renames safely, blocks atomically on edited obsolete files (unless `--force`) or tampered/symlinked/protected control paths, runs the same preflight for `hyper update --dry-run --json` as apply, surfaces obsolete files (clean vs locally edited) in `hyper diff` and `hyper add --diff`, and adds a non-fatal `untracked-files` warning in `hyper doctor` for pre-existing orphaned files under installed component directories.
- **Full-workspace security audit (23 findings across 15 packages):**
  - **`@hyper/webhook`:** decoded each `/`-delimited path segment independently in `decodePath()` to match `@hyper/core`'s `Router.decodeSeg()`, closing a signature-verification bypass on dynamic routes via malformed `%XX` in another segment.
  - **`@hyper/cache` & `@hyper/core`:** flushed (and cleared) staged `RequestContext` `cookies()` and `responseHeaders` onto responses before `isShareable()` runs so responses setting cookies, `Cache-Control: private|no-store`, or `Vary` via context helpers are never cached across callers.
  - **`@hyper/upstash`:** passed `nextSigningKey: nextSigningKey ?? currentSigningKey` to `@upstash/qstash`'s `Receiver` and omitted forwarding `Upstash-Region` when explicit keys are configured (stopping silent fallback to ambient `QSTASH_*` env keys), and added lock `owner` tokens with atomic Lua `eval` compare-and-delete/pexpire in `upstashIdempotencyStore()`.
  - **`@hyper/session`:** rejected empty (`""` / 0-byte) secrets in `validateSessionSecret()` even when `allowShortSecret: true` is set.
  - **`@hyper/proxy`:** enforced `ENCODED_TRAVERSAL` on prefix-scoped `proxy({ prefix, target })` when `target` has no base path and `stripPrefix` is `false`.
  - **`@hyper/effect`:** threw `HyperError` outcomes from `runEffect*` into `@hyper/core`'s error pipeline (and cleared staged side effects on raw `Response` failures) so Effect failures drop staged `cookies()`/`responseHeaders` and execute `request.onError` and `formatError`.
  - **`@hyper/evlog`:** isolated per-build `env.secrets` redaction state via `context()` + private symbol so sharing an `evlogPlugin()` across builds or `testApp()` clones cannot clobber redaction.
  - **`@hyper/oauth`, `@hyper/dev-mcp`, `@hyper/mcp`, `@hyper/testing`, `@hyper/cron`:** preserved valid `hyper.oauth` transaction cookies until `state` is verified, matched mixed intra-segment and relative-path `meta.internal` routes in `dev-mcp`, guarded `config.toolScopes` and cron `PRESETS` lookups with `Object.hasOwn`, and used `..%2f` traversal payloads that survive WHATWG `new URL()` in `fuzzRoute()`.
  - **`@usehyper/cli`:** added symlink-safe `resolveSafeProjectPath()` (`realpath` + per-segment `lstat`) across registry read/write/delete and `compressDir()` sidecars; validated `registryUrl` (HTTPS or loopback HTTP, no credentials/query/fragment, `redirect: "error"`, timeout, size cap), remote `component.name`/`version` match, and manifest `file.sha256`; blocked sensitive control-file drops (`bunfig.toml`, `.git/**`, `.npmrc`, `.env*`, `package.json`, `hyper.*.json`) and `@base/` escapes; tightened `isValidPeerDep()` to strict semver/dist-tags across `add` and `init`; added `sanitizeTerminal()` stripping CSI/OSC/DCS/C1/C0 sequences across CLI views and diffs; and made `hyper security` fail on non-finite/`<= 0` global or per-route `bodyLimitBytes`.
- **`@hyper/log`:** redacted snake_case, camelCase, and kebab-case spellings of secret names alike (`accessToken`, `access-token`, `access_token`), added `id_token`, `client_secret`, and `private_key` to the built-in defaults, and made `log({ redact })` extend those defaults instead of replacing them, keeping `password` and other secrets masked.
- **`@hyper/core`:** isolated mounted sub-app `.decorate()` singletons strictly to their sub-app's routes (stopping parent-app leakage and sibling sub-app collisions while preserving boot and `dispose()` lifecycles), added pre-parse `assertJsonDepthText()` before `JSON.parse()` on WebSocket frames and removed `<any>` from `WsSocketData`, fixed `validateResponses()` `null -> 204` / `HEAD` / `Blob` / multi-`Set-Cookie` handling, widened `RouteBuilder.derive()` to lazily expose full `{ req, url, ctx, params, query, headers, cookies, responseHeaders }`, stripped `Server` and handled immutable `Response` overrides in `prepareStaticResponse()` even under `MINIMAL_SECURITY`, backed `group.call()` with `RequestContext`, closed percent-encoded `?%5Fmethod=` override bypass in `urlHasQueryKey()`, normalized `resource()` trailing slashes with lazy `url`/`cookies`/`responseHeaders`, made `acceptsEncoding()` case-insensitive on `encoding`, and guarded `invoke()` path params with `Object.hasOwn`.
- **`@hyper/core`:** flushed `cookies().set()` / `cookies().delete()` and `responseHeaders` onto outgoing `Response` objects across all dispatch paths (`app.fetch()`, `Bun.serve` default & `MINIMAL_SECURITY`, sync/async handlers, JSON POST fast path, and immutable `Response.redirect()` responses), stripping `server` headers, preserving multi-value `Set-Cookie`, and keeping zero overhead when unused.
- **Workspace-wide security & architecture alignment:** audited and aligned all remaining workspace packages (`idempotency`, `proxy`, `msgpack`, `rate-limit`, `cache`, `ip-filter`, `health`, `otel`, `circuit-breaker`, `csp`, `etag`, `llms-txt`, `subscribe`, `timing`, `compress`, `context-storage`, `client`, `trpc`, `openapi`, `openapi-valibot`, `testing`, `create-hyper`, `auth-jwt`, `webhook`, `upstash`, `arcjet`, `api-key`, `basic-auth`, `workos`) with `@hyper/core` 1.5.0 standards — caller-scoped idempotency & `Range`/`206` bypass, unconditional forwarded-header stripping in `proxy`/`arcjet`, fail-closed `ip-filter` & `auth-jwt` falsy-user/global-prototype fixes, atomic SQLite rate-limiting + `[Symbol.asyncDispose]`, `msgpack` bounds/depth guards, `workos` cookie validation & rotated `Set-Cookie` preservation, `trpc` 5xx redaction, `client` cross-origin header protection & SSE byte caps, `tagMiddleware()` adoption, and truthful `"sideEffects": false` lazy initialization.

## [1.5.0] - 2026-12-24

Modular 6-domain `@hyper/core` re-architecture (~59% smaller bundle, standalone tooling, composable `defineEnv`/`decorate`/`derive`, `tagMiddleware`, `[Symbol.asyncDispose]`), `@hyper/evlog` wide-event observability, and a full repo-wide security & code-quality hardening pass across all packages and `@usehyper/cli`.

### Added

- **`@hyper/core` (1.5.0):** reorganized core into 6 single-responsibility domains (`runtime/`, `routing/`, `http/`, `security/`, `schema/`, `tooling/`), added composable `defineEnv()`, `decorate()`, and `derive()` plugins with explicit `"root" | "scoped"` sub-app mount enforcement, added native `[Symbol.asyncDispose]` on `HyperApp` (`await using api = app(...)`), and added unified standalone `invoke()`, `testApp()`, `toOpenAPI()`, `toMCPManifest()`, and `toClientManifest()` helpers accepting either `HyperApp` or `Hyper`.
- **`@hyper/evlog`:** native [evlog](https://www.evlog.dev) wide-event observability integration with one-line `evlog(config)` setup (accepts `evlog.config.ts` directly without manual `initLogger`/`toLoggerConfig`/`toMiddlewareOptions` boilerplate), automatic `ctx.log` typing (`ForkableLogger`), `useLogger()`/`getLogger()` via `AsyncLocalStorage`, `log.fork()` and `log.audit()`, `EvlogError` & `HyperError` bridging (compatible with RFC 9457 `formatError`, keeping `EvlogError.internal` strictly in server logs), safe-by-default PII + `env.secrets` redaction, sanitized `X-Request-Id`, deferred streaming emission for SSE/NDJSON/AI SDK responses, graceful `dispose()` drain flushing, and full `app.fetch()` / `Bun.serve` / `invoke()` parity.

### Fixed

- **`@hyper/core`:** `readTextBody()` no longer skips reading `req.body` when `Content-Length: 0` is spoofed on a request carrying a body, closing a `bodyLimitBytes` bypass on `app.fetch()`.
- **`@hyper/core`:** `timingSafeEqualStr()` now checks UTF-8 byte length instead of UTF-16 `.length` so multi-byte inputs cannot throw `RangeError`; `problem()` preserves multi-value `Set-Cookie` headers and strips `server`; static string shorthand routes respect `security: { headers: false }`; `isClientError()` / `errorWireStatus()` recognize Bun's `413` body-limit rejection; added WeakMap-backed `resolveRequestId()` / `setRequestId()` / `getRequestId()`.
- **`@hyper/core`:** unified `VERSION` export with `package.json` (`1.5.0`) instead of stale `"1.0.0"`.
- **`@hyper/session`:** encapsulated `SessionHandle` internals with `#private` fields so `Object.keys(ctx.session)` and `JSON.stringify(ctx.session)` can never expose the HMAC signing secret or internal state.
- **`@hyper/oauth`:** enforced OIDC UserInfo `sub` verification (no longer swallowed by fallback `catch`) and allow-listed profile merging, added `redirect: "error"` on upstream token/userinfo/discovery fetches, enforced Microsoft `consumers` vs `organizations` tenant-class `tid` checks, applied `extraParams` before security params, verified `state` before clearing cookies on `?error=`, rejected empty secrets even with `allowShortSecret`, and fixed relative `errorRedirect` `#fragment` handling.
- **`@hyper/mcp` & `@hyper/dev-mcp`:** applied baseline `applyDefaultHeaders` across MCP & protected-resource responses, replaced duck-typed RPC errors with `McpRpcError` (stopping internal error message leaks), failed closed on omitted RFC 8707 `audience` unless `allowMissingAudience: true`, masked form-urlencoded & non-JSON bodies with recursion depth cap in `dev-mcp`, blocked `meta.internal` routes & dev-mcp self-invocation, clamped ring-buffer `limit` against `RangeError`, and validated tool arguments strictly.
- **`@hyper/effect`:** enforced registered `effectMiddleware` on `.use(effectRoute)`/`.router()` with preserved mixed middleware ordering and `middlewareTags`, made `#mountEffectSubApp()` fail closed on root-only config and isolated sub-app error maps, forwarded `server` in `EffectHyper.fetch()`, sanitized SSE frames against CR/LF/NUL injection with pull-based backpressure, stopped leaking query strings in tracing spans and raw `TimeoutError` messages in `504` responses, preserved parent `Layer` on `effectRoute.catchTag()`, and isolated `testApp()` runtime disposal.
- **`@hyper/log`, `@hyper/evlog`, `@hyper/sentry`, `@hyper/cron`:** eliminated `_logRequestId`/`_logStartedAt` leaks via `@hyper/core`'s WeakMap request-ID helpers, sanitized `X-Request-Id`, added prototype-safe depth-capped redaction, bounded `axiomDrain`/`fileDrain` queues + timeouts + `[Symbol.asyncDispose]()`, lazily initialized ALS/integrations/caches (`"sideEffects": false`), fixed `cron` interval overflow/`maxRuns: 0`/eager timezone checks, and added graceful `drain()` + `[Symbol.asyncDispose]()` with per-boot isolation.
- **`@hyper/env` & `@hyper/static`:** enforced trimmed `minLength` on `e.secret()`, rejected non-string/number coercion to `0` in `e.int()`/`e.port()`, scoped `hyperEnv()` `source`, enforced `clientPrefix` & overlap checks on `extends`, fixed `static` `realpath` cache poisoning, blocked symlinks to dotfiles, preserved `Vary`/`Set-Cookie` and stripped `server`, returned minimal `416` headers, and hardened byte-range parsing.
- **`@usehyper/cli`:** replaced static runtime `@hyper/core` imports in `client`/`mcp`/`openapi` commands with lazy `loadComponentModule("core")` (fixing external installs), sandboxed lockfile paths in `remove`/`doctor`, validated env-writer keys/newlines, `peerDeps` names (`--`), and registry slugs, fixed ANSI `table()` truncation, JUnit-on-failure, `--port` validation, and string-aware JSONC trailing-comma stripping.
- **`@hyper/testing`:** tightened `fuzzRoute()` attack corpus so `X-HTTP-Method-Override`, prototype-pollution payloads, deeply nested JSON (`>64` levels), and spoofed `Content-Length: 0` oversized bodies require strict `400`/`413` rejections rather than accepting any `< 500` response.

### Changed

- **`@hyper/core` (breaking — 1.5.0):** slimmed `HyperApp` to the pure HTTP runtime (`fetch`, `routes`, `websocket?`, `routeList`, `config`, `dispose`, `[Symbol.asyncDispose]`), moving `invoke()`, `testApp()`, `toOpenAPI()`, `toMCPManifest()`, and `toClientManifest()` to standalone exports, adding `tagMiddleware()`, moving `env`/`decorate`/`derive` on `app()` to `plugins: [defineEnv(...), decorate(...), derive(...)]`, unifying `RouteCapabilities` (`body` + `ws`), renaming `HyperApp.__config` → `config` and `GroupBuilder._buildGroup()` → `toRouteGroup()`, and cutting bare `app()` minified bundle size by ~59% (`56.5 KB` → `23.3 KB`) while keeping 100% secure defaults.
- **Repo-wide modular architecture & code standard:** decomposed large single-file packages (`@hyper/effect`, `@hyper/evlog`, `@hyper/cron`, `@hyper/static`, `@usehyper/cli` UI) into domain-focused modules matching `@hyper/core`, standardized on `tagMiddleware()`, lazy prebaked `Headers` (truthful `"sideEffects": false`), strict typing without `as any`/`as never` escapes, and codified the bar in `AGENTS.md`.
- **`README.md`:** labeled the minimal-mode benchmark row explicitly (`Hyper (minimal)`), updated the component count (`53`), and tightened copy.

## [1.4.0] - 2026-12-23

First-class WebSockets, RFC 9457 Problem Details, OAuth 2.1 / OIDC client & MCP resource server, type-safe `@hyper/env`, 11 third-party integrations, and per-package performance telemetry.

### Added

- **First-class WebSocket routes (`app.ws()`) in `@hyper/core`:** Bun-native `Bun.serve({ websocket })` pub/sub (`ws.subscribe`/`ws.publish`), typed path params and Standard Schema message validation, middleware and `.derive()` running before HTTP upgrade, default cross-site WebSocket hijacking (`Origin`) protection (`allowedOrigins` / `allowAnyOrigin`), prototype-pollution and JSON depth guards, bounded frame/idle/backpressure defaults, subprotocol negotiation, sub-app composition, and crash-proof sync/async callback isolation ([#22](https://github.com/pontusab/hyper/issues/22)).
- **Pluggable `formatError` and RFC 9457 Problem Details (`problemJson()`, `problem()`) in `@hyper/core`:** opt-in `formatError` hook on `new Hyper({ formatError })` / `app({ formatError })` covering thrown `HyperError`s, validation failures, `404`, `405` (preserving `Allow`), method-override rejections, and unhandled `500`s with full `app.fetch()` / `.listen()` parity and fail-closed fallback ([#27](https://github.com/pontusab/hyper/issues/27)).
- **`@hyper/oauth`:** zero-dependency OAuth 2.1 and OpenID Connect login client with mandatory PKCE `S256`, HMAC-SHA256 signed `HttpOnly` transaction cookies, JWKS ID-token verification (`iss`, `aud`, `exp`, `nonce`), RFC 9207 issuer checks, automatic session ID rotation, open-redirect sanitization, `ctx.auth` / `requireSession()` integration, generic `oidc()` discovery, and presets for Google, GitHub, Microsoft, Discord, and Linear ([#18](https://github.com/pontusab/hyper/issues/18)).
- **OAuth 2.1 Resource Server support in `@hyper/mcp`:** optional `oauth` configuration and `protectedResourceMetadata()` helper implementing RFC 9728 `/.well-known/oauth-protected-resource` discovery, RFC 8707 audience binding, and RFC 6750 Bearer `WWW-Authenticate` challenges including per-tool `insufficient_scope` (`403`) incremental consent ([#19](https://github.com/pontusab/hyper/issues/19)).
- **`@hyper/env`:** zero-dependency type-safe environment variables and secrets for Bun with Standard Schema v1 builders (`e.*`), `secret()` auto-redaction in `console.log`/`Bun.inspect`/`JSON.stringify`/`@hyper/log`, Bun-native hosting presets (`fly()`, `railway()`, `render()`, `vercel()`), integration presets, and `toEnvExample()`.
- **Integrations, each installed on its own:** `@hyper/better-auth`, `@hyper/clerk`, `@hyper/supabase`, `@hyper/workos`, `@hyper/stripe`, `@hyper/polar`, `@hyper/sentry`, `@hyper/posthog`, `@hyper/flags` (LaunchDarkly, PostHog, and other OpenFeature providers), `@hyper/inngest`, `@hyper/upstash`, and `@hyper/arcjet`.
- **Shared bases:** `@hyper/auth` (`ctx.auth`, `requireSession()`) and `@hyper/billing` (checkout and customer portal routes). The integrations install them when needed.
- **`webhookEvents()` in `@hyper/webhook`:** a route with one typed handler per event type, for any Standard Webhooks sender or a service's own SDK.
- **`isClientError()` in `@hyper/core`** tells the caller's mistakes from the app's, for error reporters.
- The MCP audit and `hyper security --check` recognize `requireSession()`.
- **Per-package performance & bundle telemetry (`tools/bench-packages.ts`):** reproducible `Bun.build` bundle delta and interleaved hot-path `app.fetch()` overhead measurements for all 54 packages, exposed via a compact impact icon + popover on every package doc page, `/r/index.json`, `/r/<name>.json`, `/mcp`, `hyper add <pkg> --info`, and `hyper list`.

### Fixed

- Handlers using rest parameters (`(...args) => ...`), default parameters (`(c = {}) => ...`), or `arguments` now always receive the request context across `app.fetch()`, `.listen()`, middleware chains calling `next(value)`, and `@hyper/effect` ([#49](https://github.com/pontusab/hyper/issues/49)). Also inlined `trackServer()` and non-parameterized JSON fast paths in Bun native route compilation.
- `@hyper/webhook` rejected every delivery signed with a Supabase secret in the `v1,whsec_…` form.
- The CLI spinner stayed on one line. Long status text no longer wraps and reprints every frame.

### Changed

- **Faster default-security hot path:** SIMD pre-check in `urlHasQueryKey`, fast inline `currentIpServer` check, and a dedicated secure JSON POST fast path in `compileJsonPostHandler`.
- Disclose Hyper's minimal benchmark preset next to results in `README.md`, `/docs/benchmarks`, and the homepage chart, rename "Real-world" to "Params + POST", and add CPU cooldown pauses plus a `hyper-default` target to `tools/bench-techempower.ts` ([#50](https://github.com/pontusab/hyper/issues/50)).
- Interactive CLI prompts, help, `hyper add`, and `hyper list` use shorter labels and quieter output.

## [1.3.1] - 2026-12-22

Broad security hardening across core and 11 first-party components: JSON nesting depth limits, strict `Content-Length`/query/`file()`/`redirect()` boundary guards, static symlink sandboxing, path-scoped proxy SSRF protection, dual-stack rate-limit isolation, RFC 7515 JWT hardening, bounded in-memory stores, and uniform MCP JSON-RPC input validation.

### Security

- **JSON nesting depth cap (`security.maxJsonDepth`, default `64`).** Deeply nested JSON payloads are rejected with `400 json_too_deep` under both `app.fetch()` and `.listen()` (preventing stack-overflow / CPU DoS), while small payloads skip scanning completely.
- **Core boundary hardening.** Strict integer validation on `Content-Length` prevents malformed headers (`""`, `"-1"`, `"1e2"`) from dropping bodies or bypassing `bodyLimitBytes`; query parsing strips `__proto__`, `constructor`, and `prototype`; `file()` rejects null bytes; `redirect()` rejects CR/LF/NUL control characters.
- **`@hyper/static` blocks symlink escapes outside `root`.** Files, index files, SPA fallbacks, and precompressed sidecars are checked with `realpath()` and refused with `403` unless `followSymlinks: true` is opted in.
- **`@hyper/proxy` blocks path-scoped `target` traversal.** Requests whose rewritten pathname escapes a target URL's base path are refused with `502`.
- **`@hyper/rate-limit` unwraps dual-stack IPv4-mapped IPv6 addresses (`::ffff:a.b.c.d`)**, canonicalizes IPv6 `/64` prefixes, and bounds `memoryLimiter({ maxEntries })` (`100_000` default) so unique keys cannot exhaust memory.
- **`@hyper/auth-jwt` rejects RFC 7515 `crit` header extensions and non-base64url token malleability.**
- **Bounded memory & uniform input validation across components.** Route-level `webhook()` enforces `maxBytes` on `rawBody` routes; `csp()` JSON-encodes `reportUri` and rejects CR/LF/`;` injection at boot; `apiKey()` strips CR/LF from `realm`; `memoryStore()` (`@hyper/idempotency`) and `memorySessions()` (`@hyper/session`) cap entries (`maxEntries`, default `100_000`); `@hyper/mcp` and `@hyper/dev-mcp` parse JSON-RPC bodies through core's `parseJsonBody()` (enforcing size, depth, and prototype-key guards) and recognize dual-stack loopback `::ffff:127.0.0.1`.

## [1.3.0] - 2026-12-22

Security hardening across core, CLI, session, cache, log, and API key auth, plus single-file `AGENTS.md` agent rules. Some changes tighten behavior: look for **Breaking**.

### Security

- **`.router()` no longer publishes unprefixed/unprotected duplicates.** Routes added with `Hyper.router()` were registered a second time by `app()`, bypassing the app's prefix and middleware (or failing with `Duplicate route` without a prefix).
- **Mounted sub-apps preserve `.derive()`, `.decorate()`, plugin `dispose`, and scoped plugin hooks (`before`, `after`, `onError`), and fail closed on app-wide config.** Guards in `.derive()` and plugins such as `authRateLimit()` now run on mounted sub-app routes instead of being dropped. **Breaking:** mounting a sub-app with app-wide plugin hooks (`preRoute`, `onResponse`, `onNotFound`, `context`, `build`), `env`, or `security` throws at startup instead of silently ignoring them; move those to the root app.
- **Calling `next()` twice can no longer skip middleware.** Chains of three or more middleware no longer share a mutable index counter, so retry middleware re-runs intermediate auth checks instead of bypassing them.
- **`hyper env --check` no longer prints secrets.** When no `env` schema is declared it prints `no env schema` instead of dumping `process.env`; when a schema is declared it prints variable names only unless `--unsafe-print` is passed.
- **`cache()` skips requests with a `Range` header**, so partial requests neither poison cached full files nor receive a cached `200` body.
- **`@hyper/log` automatically redacts `env.secrets`.** Names and dot-paths listed in `env.secrets` are merged into the log redaction set at startup and marked on parsed env via `getSecretPaths()`.
- **`apiKey()` rejects every falsy return value from `verify`** (`0`, `""`, `NaN`, `false`, `null`, `undefined`).
- **Static responses carry default security headers under `.listen()`.** `route.<verb>().staticResponse()` bakes default headers and route `meta.headers` overrides once when building Bun's native route table, matching `app.fetch()` with zero per-request JS overhead.
- **`csrfGuard()` binds CSRF tokens to the active session ID.** Tokens are derived with HMAC-SHA256 from the session ID, rotated on login and `ctx.session.regenerate()`, and cleared on `ctx.session.destroy()`, so a cookie planted before login no longer works afterward.

### Fixed

- If a plugin fails during startup, earlier plugins that already built are disposed before the next request retries boot.

### Changed

- `agent-rules` installs only `AGENTS.md`, which now has the examples from `.grok/rules/hyper.md`.

## [1.2.0] - 2026-12-22

Fixes from a round of issues and wider tests. Some change behavior: look for **Breaking**.

### Added

- `authJwt()` verifies tokens signed with a private key: `jwksUrl` for identity providers such as Auth0, Clerk, or Cognito, and `publicKey` for a single key. RS256/384/512, ES256/384, and EdDSA.
- `responses` on a route describes what it sends. OpenAPI, MCP manifests, and generated clients use it, so `api.users.get()` is typed without naming the type.
- `hyper compress <dir>` writes `.zst`, `.br`, and `.gz` files for `staticFiles({ precompressed: true })`.
- `traceHeaders(c)` in `otel` passes a trace on to other services.
- `rateLimit()` and `authRateLimit()` pass `ctx` to `key`, to count per user.
- Optional health checks: `{ check, required: false }` is reported without failing `/readyz`.
- `http3` server option.
- `request.onResponse` plugin hook, which runs for every response, including errors and `404`.
- `lockMs` option in `idempotency()`.
- Redis stores for more than one server: `@hyper/session/redis`, `/rate-limit/redis`, `/cache/redis`, and `/idempotency/redis`. They use Bun's built-in client.
- `bodyLimitBytes` and `rawBody` per route, so an upload can be larger than other requests and streamed instead of held in memory.
- `retry` on events in `sse()` and `subscribe()`, and `lastEventId` in `subscribe()` handlers.
- `touch(id, ttlMs)` on session stores, to extend a session without writing its data.
- `acceptsEncoding()` in core.
- `request.onNotFound` plugin hook, for fallback pages.
- `renew(key, ttlMs)` on idempotency stores.
- `drainTimeoutMs` in `listen()`.
- `converters` in `snapshotManifest()`.
- A guide to roles and permissions.

### Changed

- **Breaking:** a path that exists with other methods returns `405` and `Allow` instead of `404`. `OPTIONS` on it returns `204`.
- **Breaking:** static text routes such as `.get("/health", "ok")` answer only their own method (and `HEAD`). They answered every method.
- **Breaking:** `otel()` continues the trace in an incoming `traceparent` header. Set `acceptTraceparent: false` on public APIs.
- **Breaking:** `idempotency()` no longer stores server errors, `408`, `409`, `425`, or `429`, so a retry runs the handler.
- **Breaking:** `ctx.log.info()`, `.warn()`, and `.error()` write their own event. They ended the request's event, so its status and duration were lost, and later calls were dropped.
- **Breaking:** `session()` saves only what was passed to `ctx.session.set()`. Changing an object from `ctx.session.get()` without setting it again was saved by some stores.
- **Breaking:** an oversized body has the error code `body_too_large` everywhere. Some requests got `payload_too_large`.
- **Breaking:** a repeated query key is a list. `?tag=a&tag=b` gave only `"b"`; it's now `["a", "b"]`, and a `400` if the schema wants one value.
- **Breaking:** the client sends strings as JSON unless you set a `content-type` header. They arrived as invalid JSON.
- **Breaking:** on `SIGTERM`, requests still open after 9 seconds are closed, so that cleanup always runs.
- **Breaking:** `hyper remove` refuses to delete files you changed. Pass `--force`.
- `hyper build` always builds. Its cache missed changes in imported files.
- The `proxy()` timeout covers only the wait for a response, not the download.
- Responses without a body, such as `notFound()`, no longer claim to be JSON.
- `application/*+json` bodies are parsed as JSON everywhere, and types that only contain the word, such as `application/x-ndjson`, nowhere.
- `cron()` prints the error of a failed job that has no `onError`.
- `compress()` compresses streams as they arrive instead of waiting for the end.
- `log()` records declared errors below `500` as warnings, and adds the status to error events.
- `staticFiles()` sends the smallest compressed file the client accepts, and ignores ones older than the original.
- `csp()` and `timingPlugin()` cover errors.
- `hyper add` and `hyper update` write nothing when a changed file would be overwritten. They wrote the other files.

### Removed

- **Breaking:** the names deprecated in 1.1.0: `corsPlugin`, `cspPlugin`, `cronPlugin`, `healthPlugin`, `llmsTxtPlugin`, `hyperLog`, `devMcpPlugin`, `authRateLimitPlugin`, `staticPlugin`, `proxyPlugin`, and `webhookPlugin`. Use `cors`, `csp`, `cron`, `health`, `llmsTxt`, `log`, `devMcp`, `authRateLimit`, `staticFiles`, `proxy`, and `webhook`.
- **Breaking:** `trpcPlugin()` and `openapiPlugin()`, which did nothing. Use `trpcHandler()` and `openapiHandlers()`.

### Fixed

- A route no longer hides another with the same shape and a different method: `GET /users/:id` and `DELETE /users/me` both work.
- `listen()` picks the same route as `app.fetch()`. With `/files/:id` and `/files/:name.json`, `/files/a.json` went to the first in production and the second in tests.
- `sse()` and `subscribe()` keep idle connections open. Bun closed them after about 10 seconds.
- A slow request that only reads the session no longer undoes changes made meanwhile, and `destroy()` signs the user out even if the handler then throws.
- `cron()`: `preventOverlap: false` works, skipped runs are counted, and an error in `onError` no longer stops the job.
- `SIGTERM` and `SIGINT` dispose database pools and plugins. The process exited without it. `cron()` stops its jobs and `log()` sends what its drains hold.
- A failed start is tried again on the next request. One failed connection made every later request fail until a restart.
- Errors in `.derive()`, in an `onError` hook, and from values JSON can't hold, such as a `BigInt`, reach `onError` and the client as a `500`.
- `staticFiles({ spa: true })` no longer hides routes, and `/.well-known/` routes work next to it.
- `staticFiles()` supports `If-Range`. Resuming a download after the file changed gave a damaged file.
- `idempotency()` renews its lock while the handler runs, so a slow payment isn't made twice.
- `etag()` keeps `Set-Cookie` on a `304`.
- The client and `invoke()` send lists, dates, forms, and binary data correctly, and keep the status of errors without a body.
- `subscribe()` in the client disconnects when you leave the loop, throws on an error status, and reads streams with CRLF line endings.
- `app.invoke({ ctx })` uses `ctx`, so `asUser()` works in tests.
- `captureEvents()` records errors and unmatched routes, `snapshotManifest()` notices changes in Valibot schemas, and `fuzzRoute()` passes healthy `GET` routes.
- OpenAPI: path parameters always have a schema, as the standard requires, bodies are marked as required, and a Zod date no longer removes the schema of the whole object.
- `hyper update` never installs an older version, which it did when the registry couldn't be reached.
- The startup message shows the installed version of core. It always said `1.0.0`.
- The docs described pinning versions in `hyper.json`, which never existed.
- An upload cut off by the size limit no longer prints an unhandled error.
- `ctx.cookies()` works when destructured.
- CORS headers are sent on errors and `404`, so browsers can read them.
- `sse()`, `stream()`, and `subscribe()` stop the source when the client disconnects, and wait for slow clients instead of buffering without limit. If the source fails, what it sent before that still arrives.
- `compress()` respects `q=0`, and leaves event streams, `206`, and `no-transform` responses alone.
- `cache()` no longer stores a `206`, which gave later callers part of a file. `If-None-Match` lists work.
- `idempotency()` replays binary responses intact.
- `fileDrain()` appends. Each event overwrote the file.
- `log()` writes dates, errors, URLs, and maps instead of `{}`, and an object that contains itself no longer fails the request.
- `wrapBunSql()` supports `sql.begin()`, `sql({ ... })`, `.values()`, `sql.unsafe()`, and nested fragments, which all failed.
- `wrapAiModel()` reports token counts from AI SDK 5 and later, and from streams.
- The SQLite stores create their folder, so the documented `./.hyper/` paths work in a new project, and wait for other processes instead of failing. Expired sessions and idempotency keys are removed.
- `proxy()` can forward a `POST` from a handler with `forward(req, body)`. It returned `502`.
- `cron()`: `MON-SUN` and `5-7` are accepted, jobs inside a daylight saving change run once, and the day after one isn't skipped.
- `createCircuitBreaker().execute()` counts a `5xx` response as a failure, and a probe that never finishes no longer blocks the circuit forever.
- `msgpack()` matches JSON for dates and `undefined`, passes streams and files through, and decodes 32-bit floats and 64-bit integers.
- `timing()` accepts descriptions outside ASCII, which failed the request. `etag()` leaves `206` alone.
- A session created and destroyed in the same request isn't saved.

### Security

- **`webhook({ path })` checks encoded paths.** With a route like `/hooks/:name`, `/hooks/%73tripe` reached the handler without a signature check. **Breaking:** a `path` with `:` or `*` throws at startup; it matched nothing, so payloads went unverified.
- **`ipFilter()` refuses incomplete ranges.** `10.0.0.0/` matched every IPv4 address. **Breaking:** it throws at startup.

## [1.1.0] - 2026-12-22

This release fixes several security problems, and some fixes change behavior. Look for **Breaking** below before updating. Components already in your project change only when you run `hyper update`.

### Added

- `hyper build --smol` bakes Bun's smaller GC heap into the binary. It lowers RSS for services with a small live heap, but slows allocation-heavy apps.
- `memoryCache({ maxEntries, maxBytes })` options.
- `valibotConverter` now emits length and range limits, formats, patterns, defaults, titles, descriptions, and examples, and supports strict objects, records, tuples, variants, and intersections.
- Components have display names, such as "JWT auth" for `auth-jwt`, shown in `hyper add`, `hyper list`, `hyper init`, and the docs. Search matches them too. Import paths and `hyper add auth-jwt` are unchanged. The name is set with `hyper.title` in the component's `package.json`.
- `clientIp()` in core, and `trustedProxies` / `trustedHeader` options on `rateLimit()`, `authRateLimit()`, and `ipFilter()` for apps behind a proxy.
- `hyper security --check` warns about MCP tools that change data without auth.
- MCP tools and generated clients get their inputs from the route's schemas. `mcpServer()` takes `converters` for validators without JSON Schema support, such as Valibot, and `allowedOrigins`.
- Generated clients accept a function for `headers`, evaluated per request.
- `SECURITY.md`, and a check that the examples in the docs compile.

### Changed

- Components are named after what they do, without the `Plugin` suffix: `cors()`, `csp()`, `cron()`, `health()`, `llmsTxt()`, `log()`, `devMcp()`, `authRateLimit()`, `staticFiles()`, `proxy({ prefix })`, and `webhook({ path })`. The old names still work and are marked deprecated.
- Docs and the `ai`, `todo`, and `workspace-api` examples use Valibot instead of Zod. Every Standard Schema validator still works, and the Zod and ArkType converters are unchanged.
- `memoryCache()` is now an LRU bounded to 10,000 entries and 64 MiB by default. It was unbounded.
- Async handlers with a request timeout allocate less and resolve one microtask earlier.
- Compiled binaries are about 5 MB smaller and idle about 2 MB lower: core no longer blocks `bun compile --trim` from removing `eval`, the interpreter, and `node:crypto`.
- **Breaking:** `hyper client` writes `client.js` instead of `client.ts`. Unnamed routes get names like `getUsersById`, two routes with the same name are an error, and responses are `unknown` until you name their type: `api.users.get<User>()`.
- **Breaking:** paths match exactly, so `/users/` no longer reaches `/users`.
- **Breaking:** app middleware always runs before route middleware.
- **Breaking:** `hyper mcp` listens on localhost. Pass `--host` to accept other connections.
- `Vary: Origin` is sent on every CORS response unless any origin is allowed.
- The Scalar and Swagger UI scripts are pinned to exact versions.

### Deprecated

- `corsPlugin`, `cspPlugin`, `cronPlugin`, `healthPlugin`, `llmsTxtPlugin`, `hyperLog`, `devMcpPlugin`, `authRateLimitPlugin`, `staticPlugin`, `proxyPlugin`, and `webhookPlugin`. Use the new names above.
- `trpcPlugin()` and `openapiPlugin()`. Neither ever did anything, although the docs said they mounted endpoints. Use `trpcHandler()` and `openapiHandlers()`.

### Security

- **Requests no longer share `ctx`.** Without `.derive()`, every request used the same context object, so concurrent requests could read each other's `ctx.user`, `ctx.session`, and other values set by middleware or plugins, and later requests could read values left by earlier ones. This affects 0.1.0 through 1.0.1. Update with `hyper update core`.
- **`authJwtPlugin()` now requires a valid token.** It only added the `route.auth()` helper, although the docs said it protected the whole app. Routes that should stay public, such as login, need `meta: { auth: false }`. `authJwt()` was not affected.
- **Static text routes run middleware and hooks.** `.get("/path", "text")` skipped them, including auth. **Breaking:** with an auth plugin installed, public ones such as `/health` need `meta: { auth: false }`.
- **Unexpected errors return a generic 500.** Their message was sent to the client. **Breaking:** throw a `HyperError` for messages clients should see. The original error is logged.
- **Rate limits and IP filters use the socket address.** They read headers a client can set (`X-Forwarded-For`, `X-Real-IP`, `CF-Connecting-IP`), so a limit or block could be avoided by changing one. **Breaking:** set `trustedProxies` or `trustedHeader` behind a proxy. `proxy()` also drops incoming `X-Forwarded-*` headers unless `trustForwardedHeaders` is set.
- **`cache()` no longer shares responses between signed-in users.** **Breaking:** requests with credentials skip the cache unless `key` is set.
- **Idempotency keys belong to a caller and URL.** Two users sending the same key and body to the same path shared one response. **Breaking:** reusing a key with a different body returns 422. Cookies are no longer replayed.
- **`authJwt({ loadUser })` rejects the request when no user is found.** **Breaking:** it ran the handler with no user.
- **`devMcp()` checks the socket address**, and refuses requests from web pages. It trusted the `Host` and `X-Forwarded-For` headers, which a remote client can set. Credentials in recorded requests are masked.
- **MCP calls carry the caller's headers and IP**, so route auth and rate limits apply. Requests from unknown web origins, and bodies that aren't JSON, are refused.
- **`health()` hides failure details** unless `exposeErrors` is set. **Breaking:** it defaulted to showing them.
- `apiKey()` and `basicAuth()` refuse to start with empty credentials.
- Body limits apply to multipart and binary bodies, webhook payloads (`maxBytes`), and MessagePack nesting.
- tRPC and Effect handlers no longer send internal error messages.
- `hyper add` refuses files that would be written outside the project.
- Updated dependencies with known vulnerabilities. `bun.lock` is now committed, and CI runs `bun audit`.

### Fixed

- Validation errors report field names for validators that use `{ key }` path segments, such as Valibot. The path was `"[object Object]"`.
- Environment errors no longer contain the rejected value. With Valibot or ArkType, an invalid `DATABASE_URL` could appear in logs and in the HTTP 500 body.
- `hyper openapi` now uses the project's installed `openapi-valibot`, `openapi-zod`, or `openapi-arktype` converter. Schemas without Standard JSON Schema support were written as a plain `{ "type": "object" }`.
- `trpcHandler()` and `trpcToHyper()` work with tRPC v11 routers. Every call returned HTTP 500. tRPC error codes now map to their HTTP status.
- The `production` template's CORS, `/healthz` probes, and logging now work, as does logging in the `ai` template. The plugins were registered on a mounted sub-app, where their hooks don't run. Existing projects need to move those `.use()` calls to the exported app.
- `wrapDrizzle()` keeps the client's other methods. `db.select()` and the rest were `undefined` on the wrapped client.
- Corrected docs and README examples that used options, methods, or imports that don't exist.
- `memoryLimiter()`, `memorySessions()`, and the idempotency `memoryStore()` now reclaim expired keys that are never read again. They previously grew for the life of the process.
- `circuitBreaker()` no longer opens on thrown 4xx errors.
- A missing path parameter in `invoke()` is a 400 instead of a 500.

## [1.0.1] - 2026-12-22

### Added

- Interactive Clack-style CLI UX with zero runtime dependencies: searchable grouped component picker (`hyper add`), interactive setup wizard (`bun create hyper` / `hyper init`), spinners, styled tables, and unified LCS hunk diffs (`hyper diff`).
- New `ai` (OpenAPI 3.1 + Scalar `/docs` + MCP) and `production` (logging, CORS, rate limiting, `/healthz` probes, Scalar `/docs`) scaffolding templates.
- New `hyper doctor [--fix]` command to diagnose toolchain, `tsconfig.json` alias & DOM libs, peer deps, local drift, and registry health.
- New `hyper remove` (`rm`) command to uninstall registry components with reverse-dependency safety checks.
- Per-command `--help`, fuzzy `"Did you mean?"` suggestions, global `-C`/`--cwd`, `--flag=value` parsing, and redesigned 24-bit truecolor `HYPER` terminal wordmark matching `hyperjs.ai`.

### Fixed

- Scaffolded apps include DOM TypeScript libs so `bun run dev` (`bun --hot --check`) typechecks the copied core source.
- `@hyper/testing` now declares `expect-type` in `peerDependencies` so `hyper add testing` prompts/installs it.

## [1.0.0] - 2026-12-21

First stable release.

### Added

- Native `Bun.serve` routing for static and parameterized routes, HTTP/2,
  `reusePort`, `maxRequestBodySize`, and `staticJson()`.
- AOT builds through `hyper build`, with `--aot`, `--trim`,
  `--no-compile-runtime`, `--explain`, `--aot-order`, and `--strict`.
- zstd content negotiation in `@hyper/compress`.
- TechEmpower-style and in-process HTTP benchmark suites.
- hyperjs.ai homepage, component registry, OG card, and favicon.

### Changed

- Toolchain is Bun 1.5: `bun check`, `bun lint`, `bun fmt`, and `bun test`.
- Request hot path uses compiled native routes, a static router map, and
  prebaked responses.
- `create-hyper` and `@usehyper/cli` publish as `1.0.0`.
- Registry components publish as `1.0.0`.
- `hyper version` reports the CLI package version.
- npm packages expose `bin` through JavaScript launchers so `npm publish` keeps the `create-hyper` and `hyper` commands.

## [0.1.0] - 2026-04-23

Initial public preview. API shape is expected to be stable for the 0.x
line; behavior changes will be called out in the changelog.

### Added

- Core runtime (`@hyper/core`): fluent `route.<method>(path).body(...).handle(...)`
  builder, Standard Schema validation (zod/valibot/arktype), groups and plain-object
  routers, typed `ctx`, middleware with output access, `app({...})`
  boot with env parsing, `.throws({...})` / `.errors({...})` error catalogs,
  `.example()` contracts, `.actionable()`, `.timeout(ms)`, `.staticResponse(res)`
  for native `Bun.serve` static routes, `app.invoke()` shared dispatch for HTTP
  / RPC / MCP / actions.
- `Hyper` class entrypoint (and `hyper()` factory alias): one polymorphic
  `.use()` composes `Hyper` sub-apps (honoring their own constructor
  `prefix`, or re-prefixed via `.use("/v1", sub)`), `HyperPlugin` instances,
  middleware, single `Route` / `Route[]`, `GroupBuilder` / `RouteGroup`, and
  ESM namespace objects. `.listen(port?)` binds `Bun.serve` with a dev
  banner and SIGTERM/SIGINT drain handlers wired in. CLI tooling sets
  `HYPER_SKIP_LISTEN=1` so the same module acts as both server entrypoint
  and introspection manifest (`hyper openapi`, `hyper routes`, `hyper bench`).
- Secure-by-default baseline: HSTS (production-only), method-override rejection,
  1MB body cap, JSON prototype-pollution guard, path traversal guard, request
  timeouts (global + per-route), strict CORS (`*` is hard-rejected unless
  `allowAnyOrigin: true`), JSON serialization that never echoes back secrets.
- Auth hardening: 32-byte minimum on JWT and session secrets with an explicit
  `allowShortSecret: true` opt-out, CSRF double-submit via `csrfGuard()`
  middleware, automatic rate-limiting of `meta.authEndpoint: true` routes via
  `authRateLimitPlugin`.
- Reliability middleware: `@hyper/idempotency` (Idempotency-Key with caching +
  concurrency lock), `@hyper/cache` (SWR + ETag + stampede protection),
  `@hyper/rate-limit` (token bucket + auth plugin), `@hyper/otel` (tracing +
  SLO recorder), `@hyper/compress` (gzip + brotli content-negotiated),
  `@hyper/csp` (CSP / COEP / COOP with nonce support).
- Persistence: `bun:sqlite` store implementations for cache, idempotency,
  rate-limit, and session.
- Integrations: `@hyper/auth-jwt` (HS256 / RS256 + `route.auth()`),
  `@hyper/session` (encrypted signed-cookie sessions), `@hyper/cors`,
  `@hyper/openapi` with pluggable schema converters (`@hyper/openapi-zod`,
  `@hyper/openapi-valibot`, `@hyper/openapi-arktype`), `@hyper/mcp` JSON-RPC 2.0
  server, `@hyper/client` codegen (with `--result-types` for `Result<T, Errors>`
  tagged unions), `@hyper/trpc` two-way bridge, `@hyper/msgpack`,
  `@hyper/subscribe` (SSE), `@hyper/dev-mcp` (dev-mode introspection server),
  `@hyper/log` structured logger with `/wrap-queries` ORM instrumentation and
  subpath exports for bun-sql / drizzle / prisma.
- Testing (`@hyper/testing`): `app.test()`, `fakeRequest`, `assertResponse`,
  `memoryKv` / `memoryDb` / `memoryRateLimiter`, `testClock`, `captureEvents`,
  `mockPlugin`, `mockCtx`, `snapshotManifest`, `signJwtHS256`, `fuzzRoute`
  with built-in attack corpus, type-level `expectTypeOf` / `expectRoute`.
- CLI (`@usehyper/cli`): `init`, `dev --test`, `build`, `openapi`, `test --fuzz
--types --reporter=junit`, `typecheck`, `env --check --unsafe-print`,
  `routes`, `client <out> --result-types`, `mcp --audit`, `add` / `diff`
  registry-driven scaffolding, `bench --tests`, `security --check`, `version`.
- Scaffolder (`create-hyper`): `bun create hyper <app>` with starter templates.
- Documentation: top-level README, getting-started guide, testing guide,
  secure-by-default reference, seven integration recipes.

### Performance

- Zero-allocation hot path: pathname extracted via `indexOf`, `URL` /
  `URLSearchParams` / `Headers` / response-headers `Headers` allocated
  lazily via a shared prototype with getters+setters, precompiled
  middleware chains at route-build time, pre-baked secure headers on
  response helpers with a `finalize()` fast-path, conditional
  `AsyncLocalStorage` wrapping (skipped when no env schema is declared).
- In-process benchmark on the hello app (`hyper bench --tests`):
  **p50 ≈ 2.0 µs, ≈ 410k rps** per simple route on the dev machine,
  heap allocation delta ≈ 1.4 MB across 10k iterations.

### Infrastructure

- Monorepo workspace across 24 packages, all at `0.1.0`.
- 191 tests across 40 files, covering happy paths, secure-default edge
  cases, fuzz corpus, and a real `Bun.serve` end-to-end harness.
- GitHub Actions workflow running test / typecheck / bench --tests /
  security --check gates on every PR.
