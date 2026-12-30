# ADR 0018 — Identity changes are kept in an audit trail

- **Status**: Accepted
- **Date**: 2026-12-28

## Problem

Creating an actor, issuing or revoking its tokens and disabling it were written to the
process log only. A log can be rotated away, is not part of a database backup and is
not written in the transaction that makes the change. After a suspected leak there was
no durable answer to "who gave this actor a token, and when".

Events could not hold these records: every event belongs to a project, and an actor
belongs to none.

## Alternatives

1. A system project that owns identity events. Reuses the event log and the broker, but
   needs a project nobody may join, special cases in membership and in consumers, and
   publishes identity changes on the broker where every consumer could subscribe.
2. Make `event_log.project_id` nullable. Changes the contract of every reader and of
   the subject scheme for one kind of record.
3. A separate append-only table, read through an admin-only endpoint.

## Decision

Option 3.

- Table `identity_audit`: `action`, who did it (`by`), whose identity changed
  (`actorId`), `detail`, the request's correlation id and the time.
- Actions: `actor.created`, `actor.disabled`, `token.issued`, `tokens.revoked`.
- The row is written in the same transaction as the change. A change that fails leaves
  no record, and a record cannot exist without its change.
- A repeat that changes nothing (disabling a disabled actor, starting again with the
  same bootstrap hash) adds no record.
- What the server does from its configuration at start (the bootstrap administrator and
  its token) has `by: null` and `detail.source: "configuration"`.
- A token is identified by a fingerprint: the first 12 hex digits of its SHA-256. It
  tells an actor's tokens apart and matches what an operator can compute from a token
  they hold. Neither the token nor the whole hash is stored.
- `GET /v1/audit?after=&limit=&actor=` returns records oldest first. Admin only.
- Updates and deletes are refused by a trigger, as for the event log.

## Trade-offs

- Identity changes are not on the broker, so nothing can react to them as they happen.
  A consumer that needs them has to poll the endpoint. None exists yet.
- Execution credentials (one per lease) are not recorded here. Their life is the
  lease's, which the event log already records as `warren.task.leased` and its ending.
- Failed authentication is not recorded here. It stays in the log, with the address,
  because an attacker could otherwise fill a table that is never pruned.
- A token that expires leaves no record at expiry; its issue record carries
  `expiresAt`.
- Project membership stays where it was: `warren.membership.set` in the project's
  event log.
- The table grew without bound when this was written; it grows with administrative
  acts, not with traffic. ADR 0019 has since given it a retention limit.

## Security

The trail names every actor and shows when credentials changed, so only an admin reads
it; an execution credential cannot (it may only `POST` to a fixed set of paths). A
fingerprint of 48 bits of a hash of a 256-bit random token does not help guess the
token. Someone with write access to the database can still drop the trigger; the trail
protects against mistakes and against the API, not against a database administrator.

## Operations

After a leak: `GET /v1/audit?actor=<id>` shows every token issued to the actor, by
whom, and when the others were revoked. The fingerprint of a token in hand is the first
12 hex digits of `sha256(token)`.

## Migration

`0010_identity_audit.sql` adds one table, one index and one trigger. Nothing existing
changes. Actors and tokens created before it have no records.
