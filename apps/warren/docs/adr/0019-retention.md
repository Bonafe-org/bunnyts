# ADR 0019 — History is kept for a limited time

- **Status**: Accepted
- **Date**: 2026-12-28

## Problem

The event log, the identity audit trail, the consumers' record of handled events and
the broker's stream grew without bound. Since ADR 0016 every admitted model call adds at
least two events. Both tables were append-only by trigger, so nothing could remove a
row even on purpose.

## Alternatives

1. Partition the tables by month and drop old partitions. Cheapest to delete, but needs
   the tables rebuilt, a job that creates partitions ahead of time, and cannot keep
   individual old rows that are still needed.
2. Drop the append-only triggers and delete from the application. Loses the guarantee
   that nothing else edits history.
3. Keep the triggers, and let them accept deletes only from the retention job and only
   for rows past a minimum age.
4. Archive old rows somewhere before deleting. No store for archives exists yet.

## Decision

Option 3, with a default of 30 days for both events and audit records.

- `WARREN_EVENT_RETENTION_DAYS` and `WARREN_AUDIT_RETENTION_DAYS`, default 30 each;
  0 keeps that history forever.
- The control plane applies the policy at start and then hourly, in batches of 5000
  rows per transaction.
- An event is removed, together with its outbox row, when it is older than the limit
  **and** was published. It is kept regardless of age while it is still waiting in the
  outbox, while a consumer has it set aside in `dead_event`, or while a knowledge
  record cites it as evidence.
- A consumer's record of a handled event is removed only when it is older than the
  limit and the event itself is gone. While an event exists it can be replayed, and
  that record is what makes the replay harmless.
- The stream is given the same maximum age. This is the one setting Warren changes on
  an existing stream.
- The triggers accept a delete only inside a transaction that sets
  `warren.retention = 'on'`, and only for rows at least one day old. The floor is in
  the database so that a wrong cutoff in the application cannot remove recent history.
  Updates remain impossible for everyone.
- State is not history: tasks, leases, budgets, reservations, usage records, knowledge
  and experiments are never removed by retention.

## Trade-offs

- History older than the limit is gone: `GET /v1/projects/:id/events` and `replay`
  reach back 30 days, no further. Anything that must outlive that has to be state, or
  cited as evidence, or copied out by a consumer in time.
- Thirty days is short for an audit trail. Whoever needs to answer "who issued this
  token" months later should raise `WARREN_AUDIT_RETENTION_DAYS`, or set it to 0.
- Row-by-row deletes are slower than dropping partitions and leave the space to
  autovacuum. Acceptable at the sizes measured so far; revisit with real volumes.
- A database user that can set a session variable can pose as the retention job. The
  triggers guard against mistakes, not against someone who already has write access to
  the database. The one-day floor still holds for them.

## Security

- Deleting audit records is itself a way to hide tracks. Retention removes them by age
  only, never by actor or action, and the backup taken before the limit still has them.
- No endpoint triggers or configures retention; it is set in the environment of the
  control plane.

## Operation

- A first start with this version removes everything already older than the limit.
  Take a backup first if that history matters.
- The job logs `retention applied` with the three counts when it removed something.
- An old unpublished event or a `dead_event` row blocks nothing but itself.

## Migration

`0011_retention.sql` replaces the two trigger functions and adds indexes on the time
columns. It deletes nothing. Raising or zeroing the limits later needs no migration;
lowering them takes effect on the next pass.
