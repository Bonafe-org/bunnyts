# ADR 0020 — Nodes share a budget by asking the node that owns it

- **Status**: Accepted
- **Date**: 2026-12-29

## Problem

A budget held only inside one Warren node. Work for the same project that ran under
another node, on another machine with its own database, was limited separately or not at
all, so the sum could pass any limit. Reservations are safe because they happen in one
database transaction (ADR 0010); two databases have no such transaction.

Direction given by the project owner: Warren nodes coordinate budgets among themselves.
Provider credentials stay with the instances; Warren holds none.

## Alternatives

1. **Several control planes on one database.** Keeps the transaction, but it is one
   node with replicas, not nodes that coordinate, and the worker hub, the relay and the
   request limiter are all single-process today.
2. **Allowances.** The owning node hands each peer a slice of the budget; the peer
   enforces it locally and returns what it did not use. Few round trips and it tolerates
   a short outage, but it needs new accounting on both sides, strands capacity in slices
   and has to decide what a vanished peer's slice is worth.
3. **Ask first.** One node owns the budget. A peer takes every reservation there before
   granting it locally, and forwards usage and closings afterwards.
4. **Consensus among nodes** (a replicated ledger). Removes the single owner. Far more
   machinery than a handful of nodes needs.

## Decision

Option 3, one level deep.

- A project on a node may name an **upstream**: the same project on another node. That
  node is the **home** of the project's budgets. `PUT /v1/projects/:id/upstream`, owner
  only; `{ "projectId": null }` detaches it.
- A node has at most one upstream node, set by `WARREN_UPSTREAM_URL` and
  `WARREN_UPSTREAM_TOKEN`. The token belongs to a `service` actor on the home node that
  is a member of the projects this node federates. The home node needs no change and no
  knowledge of its peers beyond that actor.
- **Reserving** on a federated project asks the home node first, under the same
  reservation id and ceiling. Only when it grants does the peer take its own
  reservation. The home node's refusal is returned as the refusal, marked
  `upstream: true`.
- **No answer means no.** If the home node cannot be reached, answers too late or is
  not configured, the reservation is refused (`503`). A limit nobody could check is not
  a limit.
- If the peer's own budget refuses after the home node agreed, the home reservation is
  released at once. If the home node's answer was lost, the peer asks for the
  reservation back without waiting; should that fail too, it expires on its own.
- **Usage and closings are forwarded** from a durable queue on the peer, usage first,
  at least once. The home node deduplicates by id, as it does for any client. A closing
  is sent only after every usage record of its reservation has gone out, so the home
  node never closes a reservation before it knows what was spent.
- Usage recorded while the home node is down is accepted locally and waits.
- A record the home node refuses for good is marked `rejected` and counted in
  `GET /v1/projects/:id/upstream`; it does not block the queue.
- A request that already came from another node carries `Warren-Federation-Hop` and is
  never passed on. Chains of nodes are therefore not supported: a peer's upstream must
  own the budget itself.

## Trade-offs

- **The home node is a single point of decision.** While it is down, federated
  projects get no new reservations. Running executions continue and their usage queues.
- Every federated reservation costs one request to the home node: about 9 ms more at
  the median on one machine (E8). Over a real network it will be that network's round
  trip.
- **The home node sees spending late**, by the forwarding interval (2 s) or by the
  length of an outage. Until a reservation is closed there, the home node counts its
  whole ceiling, so lateness errs towards refusing, not towards overspending.
- **A peer that vanishes** leaves its open reservations on the home node until they
  expire. What it spent and never forwarded is then unknown to the home node. This is
  the same cooperative limit as ADR 0010, now across machines; provider-side spending
  limits remain the second line.
- On the home node all of a peer's spending is attributed to the peer's service actor.
  Per-agent and per-task budgets on the home node therefore mean "per node"; the peer's
  own budgets still apply to its agents and tasks.
- Cost is estimated twice, with each node's price catalog. Budgets are enforced with
  the home node's prices. A model the home node has no price for is not counted in its
  cost budgets and shows up in `unpricedRequests`.
- Windows (day, week, month) are the home node's, in UTC, by when the usage occurred.
- A node issues at most 256 outbound requests at a time (the runtime's limit), so more
  than that many simultaneous federated reservations queue behind each other.

## Security

- The peer's token for the home node is a secret of the peer: read from the
  environment, kept redacted, sent only in the `Authorization` header and never
  returned, logged or stored in the database. Off the machine the upstream URL must be
  `https`.
- That token can reserve and report usage on the home projects it is a member of, and
  nothing else. Give each peer node its own service actor so one can be revoked alone.
- A compromised peer can exhaust the home budget by reserving, and can under-report
  what it spent. It cannot raise a limit: budgets are set by project owners on the home
  node.
- Only a project owner attaches or detaches a project, like setting a budget.

## Operation

- `GET /v1/projects/:id/upstream` shows the upstream project and the three queue
  counts. `usagePending` or `closingsPending` that keep growing mean the home node is
  unreachable or refusing this node's token. `usageRejected` above zero means spending
  the home node does not know about.
- Detaching a project stops new forwarding for it. What was already queued stays
  queued and is not sent; attach it again to drain it.
- Events: `warren.federation.upstream_set`.

## Migration

`0012_federation.sql` adds one table and one nullable column to `usage_record` and to
`reservation`. Projects without an upstream behave exactly as before.

If measurements later show the round trip per reservation is too expensive, allowances
(option 2) can be added on top: an allowance is a reservation on the home node held by
a peer, which this protocol already provides.
