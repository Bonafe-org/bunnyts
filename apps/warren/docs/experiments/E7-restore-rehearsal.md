# E7 — Restore rehearsal

- **Date**: 2026-12-28
- **Status**: Run. Hypothesis held. The first version of the refill step left duplicates
  in the stream; the step was corrected and run again.

## Hypothesis

A `pg_dump` of Warren's database, restored into an empty database, gives a copy that is
complete (every row of every table), needs no migration, keeps its rules (append-only
tables), serves requests with the credentials issued before the backup, and can refill
an empty broker with every stored event.

## Method

Script: `experiments/e7-restore-rehearsal.ts`. Per repetition, against the test
database and a throwaway stream:

1. Write some of everything: an agent, a membership, two tasks (one waiting for
   approval), a budget, a reservation, and 200 events. Publish the first half of the
   events, so the backup holds both published and pending ones.
2. `pg_dump --format=custom`, then `createdb` and `pg_restore --exit-on-error` into a
   database the script creates and drops. Nothing is restored over an existing database.
3. Compare every table: row count and a digest over all rows, independent of order.
4. Run the migrations on the copy.
5. Try to update `event_log` and delete from `identity_audit` on the copy.
6. Serve the copy: read the project's events with a token issued before the backup,
   append an event, issue a token.
7. Control: compare again after those writes. The comparison must now report the tables
   that were written.
8. Refill an empty broker, in two ways:
   - **First version (6 runs):** one empty stream. Run the relay (pending events), then
     `replay` every project and run the relay again. Messages were counted.
   - **Corrected version (3 runs):** two empty streams. Into the first, run the relay
     only, to see what a control plane started without replaying publishes. Then
     `replay` every project and run the relay into the second, which is the documented
     order. Every message of that stream is read back and compared with the event log
     by event id.

- Repetitions: 9 (three runs of 3). The control in step 7 was added for the second run,
  the corrected step 8 for the third. The database checks ran in all 9.
- Environment: one Windows 11 laptop, Bun 1.5.0, PostgreSQL 17.12 and NATS 2.15.4 in
  Docker, loopback. **The processor was at 100% from unrelated programs throughout**, so
  the times below are an upper bound for this machine, not a measure of the tools.

## Result

| Check                                                     | Across the repetitions                                 |
| --------------------------------------------------------- | ------------------------------------------------------ |
| Tables compared                                           | 25                                                     |
| Rows compared                                             | 488 – 3035                                             |
| Tables missing or different in the copy                   | none                                                   |
| Migrations pending on the copy                            | 0                                                      |
| Update of `event_log`, delete from `identity_audit`       | refused, every run                                     |
| Token issued before the backup accepted by the copy       | yes, every run                                         |
| Events read from the copy equal those read at the source  | yes, every run                                         |
| New event on the copy gets a sequence above the old ones  | yes, every run                                         |
| New audit record on the copy                              | yes, every run                                         |
| Source database unchanged by the rehearsal                | yes, every run                                         |
| Control: tables reported different after writing (6 runs) | `actor_token`, `event_log`, `identity_audit`, `outbox` |
| Stream after relaying pending events only                 | 100 of 100 expected, every run                         |
| Events queued by `replay`                                 | all of them (222 – 1443)                               |
| First version: stream after relay, then `replay` (6 runs) | equal to the events in the copy in 5 runs; +18 in one  |
| Corrected: events missing from the stream (3 runs)        | 0                                                      |
| Corrected: events in the stream more than once (3 runs)   | 0                                                      |
| Corrected: messages in the stream not in the event log    | 0                                                      |
| Dump size                                                 | 0.36 – 0.45 MB                                         |
| `pg_dump` / `pg_restore`                                  | 5 – 28 s / 6 – 64 s (machine saturated)                |
| Refilling the stream                                      | 48 – 215 s (machine saturated)                         |

## Interpretation

The copy was complete and usable in every run. Identity sequences came with the data,
so new events continue after the old ones instead of colliding with them.

**The 18 extra messages.** In one run the stream ended with 1049 messages for 1031
events. The script publishes the pending events first and then replays everything,
which publishes those pending events a second time. The broker drops a repeat only
within its two-minute duplicate window, and that run took 128 s. Nothing was lost, and
consumers skip an event they already handled (E1), but the stream held duplicates.

This is the documented at-least-once behaviour, and it gives a rule for a real restore:
**replay before starting the relay**, so each event is published once. `operations.md`
says so, and the corrected step 8 follows it: in 3 runs every event was in the stream
exactly once, including a run whose refill took 215 s, well past the duplicate window.

## Not covered

- A database of realistic size. A few thousand rows say nothing about how long a real
  dump or restore takes.
- A backup taken while writes are in progress. `pg_dump` takes a consistent snapshot,
  but that was not exercised here: the script stops writing first.
- Point-in-time recovery, replication, or restoring to another PostgreSQL version.
- Consumers resuming against the refilled stream. E1 covers repeats, not a recreated
  stream, where a durable consumer starts again from the first message.
- Workers reconnecting to a restored control plane, and leases that were open at the
  time of the backup.
- LangGraph checkpoints kept by an adapter, which live in their own schema.
- Restoring the credentials around the database (the `.env`, TLS keys).

## Reproduce

```sh
docker compose up -d
bun experiments/e7-restore-rehearsal.ts 200 3
```
