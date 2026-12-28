# ADR 0016 — Worker connections and pacing decisions as events

- **Status**: Accepted
- **Date**: 2026-12-27

## Problem

A project's event log is the only way a member can see what happened in it. Two things
passed through Warren without appearing there: workers connecting and leaving, and the
answers Warren gives when asked whether a model call may go. Both were visible only in
the server's process log, which project members cannot read. A viewer of the API could
show that a task waited, not why.

ADR 0013 left admissions out of the log on purpose: there is one per model call and it
matters for a minute.

## Alternatives

1. Keep them out of the log and add read endpoints for the `worker` and `admission`
   tables. Shows the present state, not the history; refused requests are not stored
   anywhere, so the attempts stay invisible.
2. A separate activity stream outside the event log. A second mechanism to authorise,
   retain and replay, for the same readers.
3. Record them as project events.

## Decision

Option 3. Five event types, schema version 1:

- `warren.worker.connected` and `warren.worker.disconnected`, written in the transaction
  that marks the worker online or offline. A worker serves every project it belongs to,
  so the event is written to each of those projects, with one correlation id. A
  connection that replaces a live one carries `replacedSessionId`, and the replaced
  session records nothing itself. The reason for a disconnection is the server's own
  (credential revoked, protocol error, shutting down) or, when the worker's side ended
  it, whether the close was orderly.
- `warren.admission.admitted`, `.deferred` and `.finished`, written in the transaction
  that makes the decision. A repeat of an already admitted call records nothing, as it
  decides nothing. Each refusal is a decision, so a caller that asks five times and is
  told to wait five times leaves five `deferred` events. When the caller holds an
  execution credential the event carries the task and lease.

Heartbeats and lease renewals stay out: they repeat every few seconds and say only that
nothing changed. Refused logins and rate limiting stay in the server log: they belong to
no project, and writing them to a database on every refused request would give an
attacker a way to fill it.

## Trade-offs

- Each admitted model call now adds two rows to the event log, and each refusal one. The
  cost of this on admission throughput has not been measured.
- An admission now takes the project's event-log lock, so admissions of one project are
  serialised with its other events, in addition to being serialised per provider limit.
- A worker in many projects writes one event per project on every connect and
  disconnect. A worker that reconnects in a loop multiplies that.
- If the server process dies, no disconnection is recorded; the next connection reports
  the session it replaced.
- The event log has no retention yet (see readiness.md), and this makes it grow faster.

## Security

The events carry identifiers, labels, token estimates and reasons. No prompt, no
credential, and nothing from another project: a worker event says nothing about the
worker's other projects. Members with read access see them, as with every other event.

## Operations

Expiring leases locks the logs of the projects involved in a fixed order, the same order
a connecting worker uses, so the two cannot deadlock.

## Migration

Additive. No schema change. Consumers that ignore unknown types are unaffected; a
consumer of `warren.>` will receive more messages than before.
