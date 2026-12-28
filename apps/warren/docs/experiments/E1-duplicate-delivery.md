# E1 — Duplicate delivery

- **Date**: 2026-12-27
- **Status**: Run. Hypothesis held.

## Hypothesis

Republishing every event produces zero duplicate handler effects, whether the repeat
arrives inside the broker's duplicate window or as a new broker message.

## Method

Script: `experiments/e1-duplicate-delivery.ts`. Per repetition, on a fresh project and
a throwaway stream:

1. Append 1000 events through the HTTP handler.
2. Relay them. A durable consumer writes one row per handled event to a table with no
   unique constraint, so a duplicate effect would show.
3. **Relay republish**: clear `outbox.published_at` for all of them and relay again,
   inside the two-minute duplicate window. This is a relay that crashed before commit.
4. **Raw republish**: publish the same 1000 envelopes again with no message id, so the
   broker stores them as new messages. This is what a republish outside the window
   looks like to a consumer.

Baseline: step 2 alone (1000 events, 1000 effects).

- Variables: none besides the two republish paths.
- Repetitions: 5.
- Environment: one Windows 11 laptop, Bun 1.5.0, PostgreSQL 17.12 and NATS 2.15.4 in
  Docker Desktop, everything on loopback.

## Result

Identical in all 5 repetitions:

| Measure                               | Value                         |
| ------------------------------------- | ----------------------------- |
| Messages in stream after normal relay | 1001 (1000 + project created) |
| Messages added by relay republish     | 0                             |
| Messages added by raw republish       | 1000                          |
| Handler calls                         | 1000                          |
| Effect rows                           | 1000                          |
| Duplicate effects                     | 0                             |

## Interpretation

Both barriers did their job independently: the broker dropped all 1000 relay repeats by
message id, and the consumer acknowledged all 1000 raw repeats without calling the
handler. 5000 events and 10 000 repeats give no duplicate; that is evidence, not a proof
of absence under other schedules.

## Not covered

- Effects outside the database. The guarantee is for writes made through the handler's
  transaction.
- A consumer killed mid-handler, more than one consumer process sharing a durable name,
  and concurrent relays.

## Reproduce

```sh
docker compose up -d
bun experiments/e1-duplicate-delivery.ts 1000 5
```
