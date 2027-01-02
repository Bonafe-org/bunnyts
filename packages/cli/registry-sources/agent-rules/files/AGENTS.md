# AGENTS.md

Guidance for AI coding agents working in this repository.

This project uses [BunnyTS](https://bunnyts.bonafe.org), a Bun-first TypeScript API framework. Framework components live directly in this repository under `src/bunny/<component>/` and are managed with the `bunny` CLI.

## Quick orientation

- `src/app.ts` — entrypoint; default-exports a `Bunny` instance (`export default new Bunny()...`). Bun auto-serves default exports without `.listen()`.
- `src/bunny/core/` — framework runtime, imported as `@bunnyts/core`.
- `src/bunny/<component>/` — installed components (`cors`, `auth-jwt`, `static`, `timing`, `webhook`, `health`, `cron`, etc.), imported as `@bunnyts/<component>`.
- `bunny.config.json` — registry configuration (`url`, `baseDir`, `alias`).
- `bunny.lock.json` — pinned component versions and per-file checksums.

## Coding conventions

1. Import BunnyTS modules from `@bunnyts/<component>`. These resolve to the copied source under `src/bunny/` through `tsconfig.json` paths; do not add them to `package.json`.
2. Always return responses through `@bunnyts/core` helpers (`ok`, `created`, `accepted`, `noContent`, `badRequest`, `unauthorized`, `forbidden`, `notFound`, `conflict`, `unprocessable`, `tooManyRequests`, `redirect`, `html`, `text`, `sse`, `stream`, `file`).
3. Always validate route `params`, `query`, `body`, and `headers` with a Standard Schema library (`valibot`, `zod`, `arktype`) so routes project automatically to OpenAPI, MCP, `llms.txt`, and typed clients (`createTypedClient` from `@bunnyts/client`, or `createEffectClient` from `@bunnyts/client-effect` in an Effect codebase). Prefer `valibot` in new projects, and pass `converters: [valibotConverter]` from `@bunnyts/openapi-valibot` to `openapiHandlers`.
4. Attach shared services via `.decorate()` and augment `AppContext` via `declare module "@bunnyts/core" { interface AppContext { ... } }`.
5. Keep secure-by-default headers, body limits, prototype-pollution guards, and timeouts enabled unless explicitly asked to adjust them.
6. Use `.ts` extensions on relative imports (`from "./routes/users.ts"`).
7. Prefer the chain API (`new Bunny().get(...)`) for top-level apps and `route.<verb>()` for modular route files.

## Examples

App entrypoint. `.use()` accepts plugins, route middleware, routes, and other `Bunny` instances, with an optional path prefix:

```ts
import { Bunny, ok } from "@bunnyts/core"
import { cors } from "@bunnyts/cors"
import * as v from "valibot"
import { db } from "./db.ts"
import { getUser } from "./routes/users.ts"

declare module "@bunnyts/core" {
  interface AppContext {
    readonly db: typeof db
  }
}

const NewUser = v.object({ name: v.string(), email: v.pipe(v.string(), v.email()) })

export default new Bunny()
  .decorate(() => ({ db }))
  .use(cors({ origin: ["https://example.com"] }))
  .get("/health", "ok")
  .post("/users", { body: NewUser }, ({ body }) => ok({ id: crypto.randomUUID(), ...body }))
  .use(getUser)
```

Reusable route module:

```ts
import { notFound, ok, route } from "@bunnyts/core"
import * as v from "valibot"

export const getUser = route
  .get("/users/:id")
  .params(v.object({ id: v.string() }))
  .handle(async ({ params, ctx }) => {
    const user = await ctx.db.users.get(params.id)
    return user ? ok(user) : notFound({ code: "user_not_found" })
  })
```

Typed error:

```ts
throw createError({ status: 409, code: "duplicate_email", message: "Email already in use" })
```

Test, without opening a socket (or use standalone `invoke(app, ...)` and `testApp(app, ...)` from `@bunnyts/core` for ctx/env/decorator overrides):

```ts
import { expect, test } from "bun:test"
import app from "../src/app.ts"

test("GET /health", async () => {
  const res = await app.fetch(new Request("http://localhost/health"))
  expect(res.status).toBe(200)
})
```

## Security

- Protect routes with auth middleware on the app, and open public ones with `meta: { auth: false }`. Tools exposed over MCP need auth too.
- Mark login, reset, and token routes `meta: { authEndpoint: true }` and add `authRateLimit()`.
- Check that the caller may access the record, not only that they are signed in.
- Throw `createError()` for messages the client should see. Never put a caught error's message in a response.
- Don't read `X-Forwarded-For` directly. Use `clientIp()` from `@bunnyts/core`, and set `trustedProxies` only to the number of proxies in front of the app.
- Put another framework's Fetch handler behind the app with `.mount(prefix, handler)`, not a hand-written catch-all route. Leave `trustForwardedHeaders` off.
- For work the client shouldn't wait for (audit logs, webhooks, metrics), call `defer(task)` from the handler's context, not an unawaited promise: `close()` waits for deferred tasks.
- Keep secrets in validated env, never in code, logs, or responses.
- Run `bunny security --check` after changing routes, auth, or plugins.

## Installing & managing components

Always use the `bunny` CLI instead of hand-writing component boilerplate:

```bash
bunny add cors rate-limit log evlog
bunny add auth-jwt oauth session api-key basic-auth webhook ip-filter
bunny add static cache compress etag timing circuit-breaker
bunny add health cron context-storage proxy
bunny add openapi openapi-valibot mcp dev-mcp llms-txt
bunny diff <component>       # inspect local changes vs upstream
bunny update <component>     # pull upstream updates safely
bunny add --info <component> # inspect files, deps, and docs before adding
```

## Verification commands

Run these before finishing changes:

```bash
bun check        # TypeScript typecheck
bun test         # in-process route tests via app.fetch(new Request(...))
bunny routes     # inspect compiled route table
bunny check      # lint, format, types, security, and doctor; --fix fixes the first two
```

## External documentation & MCP

- Full docs index for agents: `https://bunnyts.bonafe.org/llms.txt`
- Complete docs bundle: `https://bunnyts.bonafe.org/llms-full.txt`
- Any docs page as raw Markdown: `https://bunnyts.bonafe.org/docs/<slug>.md`
- Every page with its headings, as JSON: `https://bunnyts.bonafe.org/docs/index.json`
- Hosted MCP server: `https://bunnyts.bonafe.org/mcp`. Use `searchDocs` then `getDoc` to read how something works, and `searchComponent` then `getComponent` for a component's source.
