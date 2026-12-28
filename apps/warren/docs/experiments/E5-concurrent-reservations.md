# E5 — Concurrent budget reservations

- **Date**: 2026-12-27
- **Status**: Run. Hypothesis held.

## Hypothesis

Many agents reserving from one budget at the same time are never granted more than the
hard limit in total, no request is refused while it would still fit, and releasing
reservations returns all capacity.

## Method

Script: `experiments/e5-concurrent-reservations.ts`. Per repetition, on a fresh project
with a cost budget of 50 000 (hard, window `total`):

- 300 reservation requests are sent at once over HTTP to a real listener, spread over 8
  agent identities, each for a random amount between 100 and 1999.
- Then every granted reservation is released.

- Repetitions: 10 (3000 requests).
- Environment: one Windows 11 laptop, Bun 1.5.0, PostgreSQL 17.12 in Docker, loopback.

## Result

| Measure                                             | Across 10 repetitions |
| --------------------------------------------------- | --------------------- |
| Granted                                             | 41 – 55 of 300        |
| Sum granted                                         | 49 891 – 49 997       |
| Over the limit                                      | 0 in every run        |
| Refused although the amount still fitted at the end | none                  |
| Statuses other than granted or refused              | 0                     |
| Reserved after releasing everything                 | 0 in every run        |
| Time for 300 requests                               | 1.3 – 2.1 s           |

## Interpretation

The budget row lock serialises reservations, so the total never passed the limit and
filled it to within the size of the smallest request. Releasing left nothing behind.

The cost is throughput: reservations against one budget are handled one at a time,
about 150 to 230 per second here. That is fine for one reservation per agent execution;
it would not be for one per model call under heavy load.

## Not covered

- Reservations racing with usage reports and with expiry.
- Several budgets (project, agent, task) contended at once.
- More than one control-plane process.

## Reproduce

```sh
docker compose up -d
bun experiments/e5-concurrent-reservations.ts 300 10
```
