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

Server CPU per request over randomly drawn traffic, against BunnyTS in `MINIMAL_SECURITY` mode, which matches what the others do by default. All on Bun 1.5.0, on one Windows machine:

| Server                             | Difference (95% interval) |
| ---------------------------------- | ------------------------- |
| `Bun.serve()` alone                | −9% to +4%, none visible  |
| BunnyTS, default security settings | +1% to +15%               |
| Elysia 1.4                         | +3% to +12%               |
| Hono 5                             | +10% to +24%              |
| Fastify 5 (built for Node.js)      | +33% to +64%              |

The method, the limits, and every record are in [EXP-0013](./docs/experiments/EXP-0013.md) and the other [experiments](./docs/experiments/README.md). A pull request that makes the core clearly slower fails CI (`bun run bench:regression`).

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

Two products live here too and do not use the framework: [Warren](./apps/warren), which coordinates work between people, agents and machines, and [Akasha](./apps/akasha), which finds code that may be written better and tests the alternatives.

## Relationship to Hyper

BunnyTS is an independent fork of [Hyper](https://github.com/pontusab/hyper) by Pontus Abrahamsson and contributors. The runtime, the registry design, and the security defaults come from Hyper; the names, the CLI, the registry, and the identity are BunnyTS's own, and nothing in a BunnyTS project depends on Hyper's packages or infrastructure. Coming from Hyper? See [Migrating from Hyper](https://bunnyts.bonafe.org/docs/migrating-from-hyper). Attribution is recorded in [`NOTICE`](./NOTICE) and [`LICENSE`](./LICENSE).

## Contributing

BunnyTS is **focused exclusively on Bun** right now — we are not accepting PRs for other runtimes or host-specific adapters (Cloudflare Workers, Node.js, Deno, etc.) while the Bun-native core is settling. Once core APIs and component contracts stabilize, we plan to support a standard runtime adapter interface.

See [`CONTRIBUTING.md`](./CONTRIBUTING.md) before opening a pull request.

## Security

See [`SECURITY.md`](./SECURITY.md) for supported versions and private vulnerability reporting.

## License

MIT
