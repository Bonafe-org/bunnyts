# BunnyTS Workspace API Example

A production-structured, multi-file BunnyTS API demonstrating recommended patterns for organizing a larger backend application.

## What it demonstrates

- **Modular route composition** — Feature sub-apps (`auth`, `projects`, `issues`, `activity`) mounted cleanly in `src/app.ts` via `.use(prefix, subApp)`.
- **Typed `AppContext` & lifecycle** — Singleton services attached via `.decorate()`, per-request `x-request-id` via `.derive()`, and `Symbol.asyncDispose` for graceful shutdown.
- **Auth & RBAC** — HS256 JWT verification via `@bunnyts/auth-jwt`, role guards (`member` / `admin`), and project membership authorization.
- **Validation & structured errors** — Valibot schemas for `params`, `query`, and `body`, paired with domain `BunnyError` factories carrying `code`, `why`, and `fix`.
- **Production middleware & plugins**:
  - `@bunnyts/health` (`/livez`, `/readyz`, `/healthz` with store readiness checks)
  - `@bunnyts/cors` (explicit allow-list)
  - `@bunnyts/rate-limit` (`authRateLimit` protecting login & registration routes)
  - `@bunnyts/idempotency` (`Idempotency-Key` safe replay on `POST` mutations)
  - `@bunnyts/timing` (`Server-Timing` spans via `ctx.timing?.measure(...)`)
  - `@bunnyts/log` (wide-event structured logging)
  - `@bunnyts/openapi` + `@bunnyts/openapi-valibot` (OpenAPI 3.1 spec at `/openapi.json` & Swagger UI at `/docs`)
- **Real-time Server-Sent Events** — Live workspace activity stream at `/api/v1/activity/stream`.
- **In-process test suite** — Multi-file `bun test` suite using `@bunnyts/testing` (`call`, `assertResponse`) with isolated app instances per test.

## Project structure

```text
src/
├── app.ts                    # App composition, plugins, OpenAPI, Bun auto-serve default export
├── config.ts                 # Valibot-validated runtime configuration
├── context.ts                # Shared AppContext augmentation (`declare module "@bunnyts/core"`)
├── errors.ts                 # Domain BunnyError factories (code, why, fix)
├── db/
│   ├── schema.ts             # Domain entity interfaces
│   └── store.ts              # Repository + cursor pagination + SSE pub/sub + AsyncDisposable
├── middleware/
│   ├── auth.ts               # HS256 JWT helper, requireAuth, requireRole
│   └── request-id.ts         # x-request-id header propagation plugin
├── schemas/
│   ├── common.ts             # Shared pagination & param schemas
│   ├── auth.ts               # Register & login schemas
│   ├── projects.ts           # Project CRUD & membership schemas
│   └── issues.ts             # Issue CRUD, filters & comment schemas
└── routes/
    ├── auth.ts               # /api/v1/auth
    ├── projects.ts           # /api/v1/projects
    ├── issues.ts             # /api/v1/projects/:projectId/issues
    └── activity.ts           # /api/v1/activity
test/
├── helpers.ts                # Fresh isolated app + auth helpers
├── auth.test.ts              # Registration, login, /me, auth rate limiting
├── projects.test.ts          # Projects CRUD, RBAC, members, idempotency
├── issues.test.ts            # Issues, filtering, pagination, comments, SSE
└── ops.test.ts               # Health probes, CORS, Server-Timing, OpenAPI
```

## Run

```bash
# Development (hot reload, Bun auto-serves src/app.ts)
bun run dev

# Production
bun run start

# Typecheck & tests
bun run typecheck
bun test
```

Seeded demo accounts (development):

- Admin: `ada@acme.dev` / `password123!`
- Member: `grace@acme.dev` / `password123!`
