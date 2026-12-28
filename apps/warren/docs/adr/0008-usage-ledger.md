# ADR 0008 — Usage ledger and accounting semantics

- **Status**: Accepted
- **Date**: 2026-12-27

## Problem

Before anything can be budgeted, scheduled or optimized, Warren needs a trustworthy
record of what AI work consumed, attributable to a project, agent and task, that does
not double count and does not pretend to know more than it does.

## Alternatives

1. Derive usage from agent-framework traces.
2. Proxy every model call through Warren and count there.
3. A ledger that receives reports at the invocation boundary, idempotent on an
   invocation id.

## Decision

Option 3. One `usage_record` per model invocation, written in the same transaction as a
`warren.usage.recorded` event.

- **Idempotency.** The client-chosen invocation id is the primary key. The provider's
  request id, when present, is unique too. Repeats change nothing.
- **Separate dimensions.** Input, output, cache-read, cache-write and reasoning tokens
  are separate columns; reasoning is nullable because not every provider exposes it.
  Nothing is collapsed into one counter.
- **Provenance of the numbers.** `source` is `estimated` or `provider_reported`. An
  estimate may be replaced once by provider numbers; the event log keeps both.
- **Raw data kept.** The provider's usage object is stored as received.
- **Cost is an estimate.** It is computed from a versioned catalog with integer
  arithmetic, stored with the catalog version, and labelled as an estimate wherever it
  is shown. There is no "confirmed cost" yet, so nothing is presented as one.
- **No partial figures.** If a needed price is missing, the record has no estimate, and
  summaries count such records separately.
- **Unknown models are recorded**, unpriced, instead of rejected: losing accounting data
  is worse than an unpriced row.

Option 2 was rejected for now because it puts Warren in the request path of every model
call and ties it to provider APIs. Option 1 would make one framework the accounting
source.

## Trade-offs

- Completeness depends on reporters. A call that is not reported is not counted, and
  Warren cannot detect that today.
- Only `source` can move, once. Any other correction needs a mechanism that does not
  exist yet (reconciliation, stage E).
- Organization and workspace scopes are not modelled; `account` is a label.

## Security

Usage is attributed to the authenticated caller. Only service actors may attribute usage
to another actor, so an agent cannot push its consumption onto someone else. Prompts and
completions are never part of a usage record.

## Operation

Watch `unpricedRequests` in summaries: it means the catalog is behind the models in use.

## Migration

Additive (migration 0004). Budgets will reference these records; reconciliation will add
columns for confirmed cost without changing the meaning of the estimate.
