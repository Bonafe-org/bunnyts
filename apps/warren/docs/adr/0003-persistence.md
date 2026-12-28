# ADR 0003 — Persistence

- **Status**: Accepted (object storage part not implemented)
- **Date**: 2026-12-27

## Problem

Warren needs durable state with transactions, and somewhere for large binary results.

## Alternatives

1. PostgreSQL for everything, including binaries.
2. PostgreSQL for state, S3-compatible storage for binaries.
3. The broker as the system of record.

## Decision

Option 2. PostgreSQL 17 via `Bun.sql`, no ORM. Migrations are numbered SQL files applied
by `src/db/migrate.ts`, which records a checksum and refuses to run if an applied file
changed. `event_log` is append-only, enforced by a trigger.

Binaries will go to S3-compatible storage and events will carry references. That part is
deferred until the first artifact exists; no storage service is deployed today.

## Trade-offs

- Hand-written SQL instead of a query builder: less to learn, no generated types.
- Migrations are forward-only. A mistake is fixed by a new migration.

## Security

The database user owns the schema. Splitting a migration role from a runtime role is
future work.

## Operation

`bun run migrate` before each start; it takes an advisory lock, so concurrent runs are
safe.

## Migration

Additive changes only without a new ADR. Destructive changes need explicit approval.
