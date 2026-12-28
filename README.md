<p align="center">
  <a href="https://bunnyts.bonafe.org">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./apps/website/public/brand/bunny-wordmark.svg" />
      <source media="(prefers-color-scheme: light)" srcset="./apps/website/public/brand/bunny-wordmark-ink.svg" />
      <img src="./apps/website/public/brand/bunny-wordmark-ink.svg" alt="BunnyTS" width="420" />
    </picture>
  </a>
</p>

<p align="center">
  <strong>Build high-performance APIs with code you own.</strong><br />
  A <a href="https://bun.sh">Bun</a>-native TypeScript framework.<br />
  Add only the components you need, customize the source, and compile your API to a native binary.
</p>

<p align="center">
  <a href="https://github.com/Bonafe-org/bunnyts/actions/workflows/ci.yml"><img src="https://github.com/Bonafe-org/bunnyts/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://www.npmjs.com/package/@bunnyts/cli"><img src="https://img.shields.io/npm/v/@bunnyts/cli?label=npm" alt="npm version" /></a>
  <a href="https://bun.sh"><img src="https://img.shields.io/badge/Bun-%3E%3D1.5-black?logo=bun" alt="Bun >= 1.5" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT License" /></a>
</p>

<p align="center">
  <a href="https://bunnyts.bonafe.org">Website</a> ·
  <a href="https://bunnyts.bonafe.org/docs">Docs</a> ·
  <a href="https://bunnyts.bonafe.org/docs/quick-start">Quick Start</a> ·
  <a href="https://bunnyts.bonafe.org/docs/packages">Packages</a> ·
  <a href="./apps/examples">Examples</a> ·
  <a href="./CHANGELOG.md">Changelog</a> ·
  <a href="./CONTRIBUTING.md">Contributing</a> ·
  <a href="./SECURITY.md">Security</a>
</p>

---

## Quick Start

```bash
bun create bunnyts my-api
cd my-api
bun dev
```

```ts
import { Bunny, ok } from "@bunnyts/core"
import * as v from "valibot"

const CreateUser = v.object({
  name: v.string(),
  email: v.pipe(v.string(), v.email()),
})

export default new Bunny()
  .get("/health", "OK")
  .post("/users", { body: CreateUser }, ({ body }) => ok({ id: crypto.randomUUID(), ...body }))
  .listen(3000)
```

## Performance

BunnyTS compiles routes onto native `Bun.serve({ routes })` tables, supports HTTP/3, and compiles to standalone binaries via `bun compile` (`bunny build`).

These figures were measured on the upstream Hyper codebase at the point BunnyTS forked from it and have not been re-run under the BunnyTS name; the runtime code is the same. Single worker, 64 concurrent connections, Apple M4, Bun 1.5.0 ([source](./apps/website/lib/benchmark-data.json), [runner](./tools/bench-techempower.ts)). BunnyTS runs in `MINIMAL_SECURITY` mode in this table (response security headers, method-override check, HSTS, and request timeouts disabled to match frameworks that don't enable them by default; run `bun run bench:tfb` locally to also measure `bunny-default`):

| Framework             | Runtime |         Plaintext |              JSON |         JSON POST | Params + POST avg |   Memory |
| --------------------- | ------- | ----------------: | ----------------: | ----------------: | ----------------: | -------: |
| **BunnyTS (minimal)** | Bun AOT | **511,875 req/s** | **310,063 req/s** | **215,484 req/s** | **249,492 req/s** |    32 MB |
| Hono                  | Bun AOT |     406,430 req/s |     246,826 req/s |     186,647 req/s |     206,116 req/s |  30.7 MB |
| Elysia v2 RC          | Bun AOT |     402,964 req/s |     265,057 req/s |     163,083 req/s |     196,350 req/s |  34.8 MB |
| Elysia                | Bun AOT |     385,145 req/s |     253,445 req/s |     175,366 req/s |     206,331 req/s |  38.5 MB |
| h3                    | Bun AOT |     386,745 req/s |     233,551 req/s |     180,500 req/s |     199,811 req/s |  30.1 MB |
| Fastify               | Node 26 |     234,200 req/s |     163,987 req/s |     119,629 req/s |     141,790 req/s | 131.7 MB |
| Gin                   | Go      |     214,747 req/s |     155,839 req/s |     124,978 req/s |     134,931 req/s |  21.4 MB |
| Express               | Node 26 |     171,007 req/s |     107,302 req/s |      73,374 req/s |      86,055 req/s | 129.1 MB |

## What it includes

- **Bun-native HTTP & WebSockets:** compiles routes onto `Bun.serve({ routes })` and `Bun.serve({ websocket })` with precompressed static assets (`.zst`/`.br`/`.gz`) and Redis/SQLite stores.
- **Standard Schema validation:** validate `params`, `query`, `headers`, JSON `body`, WebSocket messages, and responses with Valibot, Zod, ArkType, or any Standard Schema v1 library.
- **One route table, multiple outputs:** generate OpenAPI 3.1/3.2 specs, typed RPC clients, OpenTelemetry spans, and MCP servers from the same route definitions.
- **Copy-in components:** install any of the 53 registry components as editable TypeScript in `src/bunny/` via `bunny add`, inspect diffs with `bunny diff`, and pull updates with `bunny update`.
- **Safe defaults:** security headers, HSTS in production, JSON nesting depth caps, body size limits, prototype-pollution guards, CSWSH `Origin` checks on WebSockets, and static audits via `bunny security --check`.

## Packages

Install any component directly into your repo with `bunny add <name>`:

- [`@bunnyts/core`](https://bunnyts.bonafe.org/docs/packages/core) — Bun-native HTTP router, Standard Schema validation (Valibot, Zod, ArkType), typed context, and security defaults
- [`@bunnyts/openapi`](https://bunnyts.bonafe.org/docs/packages/openapi) — OpenAPI 3.1/3.2 generation & Swagger UI with Standard JSON Schema v1
- [`@bunnyts/client`](https://bunnyts.bonafe.org/docs/packages/client) — End-to-end typed RPC client codegen
- [`@bunnyts/auth-jwt`](https://bunnyts.bonafe.org/docs/packages/auth-jwt) & [`@bunnyts/session`](https://bunnyts.bonafe.org/docs/packages/session) — Asymmetric JWKS/JWT auth, signed cookie sessions, and CSRF protection
- [`@bunnyts/rate-limit`](https://bunnyts.bonafe.org/docs/packages/rate-limit) & [`@bunnyts/idempotency`](https://bunnyts.bonafe.org/docs/packages/idempotency) — Per-route rate limiting and idempotent mutations (Redis, SQLite, memory)
- [`@bunnyts/log`](https://bunnyts.bonafe.org/docs/packages/log) & [`@bunnyts/otel`](https://bunnyts.bonafe.org/docs/packages/otel) — Wide-event structured logging and OpenTelemetry tracing
- [Integrations](https://bunnyts.bonafe.org/docs/integrations) — Better Auth, Clerk, Stripe, Polar, Sentry, PostHog, OpenFeature flags, and verified webhooks, each installed on its own
- [`@bunnyts/mcp`](https://bunnyts.bonafe.org/docs/packages/mcp) — Expose typed API routes as an MCP `2025-11-25` server
- [`@bunnyts/effect`](https://bunnyts.bonafe.org/docs/packages/effect) — Idiomatic Effect v4 integration (`function*` handlers, `effectProvide`, typed DI & errors)
- [`@bunnyts/testing`](https://bunnyts.bonafe.org/docs/packages/testing) — In-process test runner, contract assertions, and route fuzzing

[Browse all packages →](https://bunnyts.bonafe.org/docs/packages)

## Documentation & Examples

Read the full guides, benchmarks, and CLI reference at **[bunnyts.bonafe.org/docs](https://bunnyts.bonafe.org/docs)**.

Explore runnable apps in [`apps/examples/`](./apps/examples) — [`workspace-api`](./apps/examples/workspace-api) (full production API), [`todo`](./apps/examples/todo), [`effect`](./apps/examples/effect), [`ai`](./apps/examples/ai), [`agent`](./apps/examples/agent) (a LangChain agent), and [`expo`](./apps/examples/expo) (a mobile app, not yet run on a device).

## Relationship to Hyper

BunnyTS is an independent fork of [Hyper](https://github.com/pontusab/hyper) by Pontus Abrahamsson and contributors. The runtime, the registry design, and the security defaults come from Hyper; the names, the CLI, the registry, and the identity are BunnyTS's own, and nothing in a BunnyTS project depends on Hyper's packages or infrastructure. Coming from Hyper? See [Migrating from Hyper](https://bunnyts.bonafe.org/docs/migrating-from-hyper). Attribution is recorded in [`NOTICE`](./NOTICE) and [`LICENSE`](./LICENSE).

## Contributing

BunnyTS is **focused exclusively on Bun** right now — we are not accepting PRs for other runtimes or host-specific adapters (Cloudflare Workers, Node.js, Deno, etc.) while the Bun-native core is settling. Once core APIs and component contracts stabilize, we plan to support a standard runtime adapter interface.

See [`CONTRIBUTING.md`](./CONTRIBUTING.md) before opening a pull request.

## Security

See [`SECURITY.md`](./SECURITY.md) for supported versions and private vulnerability reporting.

## License

MIT
