# ADR 0001 — v0 roadmap

- **Status**: Superseded by [ADR 0005](0005-bunnyts-roadmap.md)
- **Date**: 2026-04-23
- **Supersedes**: n/a

## Context

BunnyTS targets four milestones (M0 skeleton → M3 production) with a
component-registry distribution model: an npm-published CLI that copies
component source into the user's repo.

## Decision

We will ship in four milestones:

1. **M0** — `@bunnyts/core` minimal (route builder, dev router, Bun adapter).
2. **M1** — Composition, context, env, plugin protocol via `@bunnyts/log`,
   CLI, `@bunnyts/testing`, canonical `apps/examples/todo`.
3. **M2** — Multi-protocol projection, `@bunnyts/client`, `@bunnyts/mcp`,
   resources/versioning, `@bunnyts/trpc`, Server Actions.
4. **M3** — OpenAPI, reliability plugins, dev MCP, compiled build
   pipeline, registry-driven CLI + benchmarks, security audit.

## Consequences

- One-package-at-a-time discipline; no package lands without tests.
- `@bunnyts/core` is the only hard dependency across the ecosystem.
- ORM/DB integrations live as docs recipes + `@bunnyts/log` subpath
  exports, never as separate `@bunnyts/*-orm` packages.
