# ADR 0007 — Tasks and leases

- **Status**: Accepted
- **Date**: 2026-12-27

## Problem

Work must be handed to machines that can vanish at any moment, without running a task
on two workers at once, losing it, or letting a worker that came back late overwrite a
newer result.

## Alternatives

1. Push tasks through JetStream and let consumer acknowledgements track ownership.
2. Leases in PostgreSQL with expiry, heartbeats and a fencing token.
3. A workflow engine.

## Decision

Option 2. Task and lease rows are the only source of truth for who may run what.

- A lease is created in the same transaction that claims the task
  (`FOR UPDATE SKIP LOCKED`), so concurrent dispatchers cannot hand out one task twice.
- A partial unique index allows one live lease per task.
- The fencing token is the attempt number. Every worker report must present the live
  lease and its token; anything else is refused.
- Leases are extended by heartbeat and collected by a periodic sweep. Disconnection
  alone does not end a lease, so a short network drop does not restart work.
- On reconnect the worker and control plane reconcile: keep, abort, or release.
- Execution is at-least-once. The system does not claim a task runs exactly once.

## Trade-offs

- A task whose worker died waits up to one lease period before another worker gets it.
- Between expiry and the old worker noticing, two processes can run the same attempt;
  only one result is accepted, but outside effects of the other still happened.
- The dispatcher is a loop in one process, oldest task first. No priorities or fairness.
- JetStream carries task events for observers but plays no part in assignment, so the
  broker can be down without stopping work.

## Security

A worker gets tasks only from projects it is a member of. It cannot cancel work on its
own or report on another worker's lease. Task input is delivered to whichever eligible
worker claims it, so secrets do not belong in task input.

## Operation

Tune `heartbeatMs`, `leaseTtlMs` and `sweepMs` together: the lease should span several
heartbeats. Watch tasks stuck in `queued` (no eligible worker) and requeue counts.

## Migration

Schema is additive (migration 0002). Scheduling policy can change without touching the
lease rules.
