# ADR 0001 — Architecture and deployment boundaries

- **Status**: Accepted
- **Date**: 2026-12-27

## Problem

Warren must work without BunnyTS, without any one CI provider and without any private
lab environment, yet it starts life inside the BunnyTS monorepo.

## Alternatives

1. A set of services (API, scheduler, event gateway) from day one.
2. A package under `packages/`, built on `@bunnyts/core`.
3. One process under `apps/warren` with no `@bunnyts/*` dependency.

## Decision

Option 3. One Bun process, organised as modules. It uses `Bun.serve`, `Bun.sql` and
four libraries (NATS client, msgpackr, zod, the OpenTelemetry API). A test fails if any
source file or the manifest references `@bunnyts/*`.

A module becomes its own service only when it needs separate scaling, isolation,
deployment or ownership, and a measurement shows it.

## Trade-offs

- Warren does not benefit from BunnyTS middleware and reimplements a small router.
- Everything scales together until something is extracted.
- `packages/` was ruled out because every package there is published to the component
  registry and must be built on `@bunnyts/core`.

## Security

One process means one trust boundary inside Warren; isolation between tenants is by
authorization checks, not by process.

## Operation

One container plus PostgreSQL and NATS. No Kubernetes.

## Migration

Moving to its own repository is a directory move plus a lockfile.
