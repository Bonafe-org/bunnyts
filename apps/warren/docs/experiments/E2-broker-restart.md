# E2 — Broker restart under load

- **Date**: 2026-12-27
- **Status**: Run. No event lost. Recovery is slower than it should be.

## Hypothesis

Restarting NATS while events are being appended loses no event and creates no duplicate
effect; the API keeps accepting events throughout.

## Method

Script: `experiments/e2-broker-restart.ts`. Per repetition:

- An open-loop sender appends 200 events/s for 20 s (4000 events) through the HTTP
  handler. It does not slow down when the broker is away.
- The outbox relay (200 ms poll) and one durable consumer run in the same process.
- At 5 s the fault is injected:
  - **restart**: `docker restart -t 2` on the NATS container.
  - **outage**: `docker stop`, 10 s pause, `docker start`.
- The outbox backlog is sampled every 100 ms. "Recovered" is the first sample, after the
  container command returns, with a backlog of at most 100 rows (half a second of load).

Baseline: none run without a fault; the comparison is against the expected totals.

- Repetitions: 5 restart, 3 outage.
- Environment: as E1. The stream uses file storage on a Docker volume.

## Result

Every repetition, both modes: 4000 accepted, 0 rejected, 4000 in the stream, 4000 effect
rows, 0 duplicates, 4000 handler calls.

| Mode             | Peak outbox backlog | Broker back → backlog recovered | Load end → fully processed |
| ---------------- | ------------------- | ------------------------------- | -------------------------- |
| restart (5 runs) | 1095 – 1375         | 6.3 – 7.6 s (median 6.6 s)      | 0.2 – 1.9 s                |
| outage (3 runs)  | 3000 – 3044         | 8.6 – 9.6 s                     | 9.3 – 15.1 s               |

## Interpretation

The hypothesis held: the outbox absorbed the outage and nothing was lost or applied
twice. Sample sizes are small, and ranges are reported rather than statistics.

Recovery is the weak point. After the broker is back, the backlog takes 6 to 10 seconds
to clear while new events keep arriving, and in the outage runs it kept growing for a
while after `docker start` returned. Likely causes, not yet isolated:

- The client's reconnect wait (2 s by default) and the time NATS needs to restore the
  stream from disk.
- The relay publishes one message at a time and waits for each acknowledgement, with a
  5 s publish timeout while the connection is down.

Neither is a correctness problem. If recovery time matters, measure a shorter reconnect
wait and pipelined publishes separately before changing either.

## Not covered

- PostgreSQL unavailability, network latency or packet loss, a second machine.
- Killing NATS without a graceful stop (`docker kill`).
- Load above 200 events/s.

## Reproduce

```sh
docker compose up -d
bun experiments/e2-broker-restart.ts restart 5
bun experiments/e2-broker-restart.ts outage 3
```
