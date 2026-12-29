# E8 — Budget federation between nodes

- **Date**: 2026-12-29
- **Status**: Run. Hypothesis held.

## Hypothesis

Two nodes that defer one project's budget to a third are never granted more than its
hard limit in total, the owning node ends up knowing exactly what was spent, and asking
it costs one loopback round trip per reservation.

## Method

Script: `experiments/e8-budget-federation.ts`. One home node and two peer nodes, each a
real HTTP listener with its own PostgreSQL database, all in one process on loopback.
Per repetition, on a fresh project with a cost budget of 50 000 (hard, window `total`):

1. 100 reservations taken and released one after another directly on the home node,
   then 100 through a peer. Time per reservation request.
2. 300 reservation requests, alternating between the two peers, each for a random
   amount between 100 and 1999, at most 100 in flight.
3. Every granted execution reports usage worth half its ceiling and settles; the
   forwarding queues are then drained.

- Repetitions: 5 (1500 contended requests).
- Environment: one Windows 11 laptop under other load, Bun 1.5.0, PostgreSQL 17.12 in
  Docker, loopback.

## Result

| Measure                                                 | Across 5 repetitions         |
| ------------------------------------------------------- | ---------------------------- |
| Granted                                                 | 44 – 53 of 300               |
| Sum granted                                             | 49 918 – 49 998              |
| Over the limit                                          | 0 in every run               |
| Reserved on the home node equals the sum granted        | yes in every run             |
| Refused although the amount still fitted at the end     | none                         |
| Statuses other than granted or refused                  | 0                            |
| Home node's `used` after draining equals what was spent | yes in every run             |
| Home node's `reserved` after draining                   | 0 in every run               |
| Usage records the home node refused                     | 0                            |
| Reservation directly on the home node, median / p95     | 9.8 – 11.8 / 14 – 17.4 ms    |
| Reservation through a peer, median / p95                | 18.3 – 22.5 / 20.9 – 39.6 ms |
| Time for the 300 contended requests                     | 1.8 – 2.8 s                  |
| Time to drain usage and closings                        | 1.1 – 1.5 s                  |

## Interpretation

The home node's row lock decides for every node, so the total never passed the limit
and filled it to within the smallest request. Forwarding left the home node with the
same figure the peers recorded. A federated reservation took roughly twice as long as a
direct one: the peer does its own work and waits for the home node to do the same.

## Found on the way

- A first version of the script sent all 300 requests at once and saw 256 of them
  refused as `upstream_unreachable` after ten seconds. Client and nodes shared one
  process, and Bun allows 256 outbound requests at a time: the clients' requests held
  every slot the peers needed to reach the home node. The script now keeps 100 in
  flight. A real node has the same ceiling for its own outbound requests (ADR 0020).
- In that run the home node had granted reservations whose answers never arrived, so
  capacity stayed locked until expiry. A peer now asks for such a reservation back
  without waiting.
- The first version ran both peers on one database, and each forwarded the other's
  usage with its own token; the home node refused those. One node, one database.

## Limits

- One machine, loopback: no network latency, loss or partition.
- No node was stopped during the run. Outage behaviour is covered by integration tests
  with a simulated unreachable home node, not measured here.
- Three listeners in one process share one event loop; the timings are not those of
  three machines.
- Small amounts of data: a few hundred reservations per repetition.

## Reproduce

```
bun --env-file=.env experiments/e8-budget-federation.ts 300 5
```

Needs `WARREN_TEST_DATABASE_URL` and a role allowed to create databases. It creates
`warren_federation_test` and `warren_federation_b_test` if missing and leaves them.
