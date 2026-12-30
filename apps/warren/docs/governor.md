# Resource Governor

The part of Warren that accounts for AI consumption. It works at the model-invocation
boundary and does not depend on any agent framework.

## Status

**Stages A, B and C are implemented.** Warren records usage that is reported to it,
estimates its cost, enforces budgets on executions that reserve before they spend, and
paces model calls against provider limits for callers that ask first. It does not yet
route or forecast anything.

| Stage            | Scope                                                                                    | State       |
| ---------------- | ---------------------------------------------------------------------------------------- | ----------- |
| A — Visibility   | Provider and model registry, price catalogs, usage ledger, estimated cost, usage summary | Implemented |
| B — Protection   | Budgets, reservations, hard and soft limits, stopping a task that spent its budget       | Implemented |
| C — Scheduling   | Provider rate limits, priority classes, cooldown after a provider rate limit             | Implemented |
| D — Optimization | Model routing, prompt caching, context management, loop detection                        | Planned     |
| E — Intelligence | Forecasting, anomaly detection, reconciliation with provider billing                     | Planned     |

## What a figure means

Three different things are easy to confuse. Warren keeps them apart and today has only
the first two:

| Kind                    | Meaning                                                          | In Warren                     |
| ----------------------- | ---------------------------------------------------------------- | ----------------------------- |
| Estimated usage         | Tokens counted locally, before or without the provider's numbers | `source: "estimated"`         |
| Provider-reported usage | Tokens from the provider's own response                          | `source: "provider_reported"` |
| Reconciled cost         | What the provider actually charged                               | Not implemented               |

**Every cost in Warren is an estimate**: reported tokens multiplied by list prices from a
catalog that an operator entered. It is not a bill, and it ignores discounts, credits,
minimums, taxes and anything else the provider applies. API responses say so in
`costBasis`.

Usage that bypasses reporting is invisible. Warren does not intercept model calls, so
the ledger is only as complete as the reporters are.

## Dimensions

Kept as separate columns and never summed into one number:

- `inputTokens`: input that was neither read from nor written to a cache.
- `outputTokens`.
- `cacheReadTokens`, `cacheWriteTokens`.
- `reasoningTokens`: only when the provider exposes it; otherwise absent, not zero.

Providers count these differently (some include cached tokens in their input figure,
some do not). The reporter maps the provider's numbers to these fields and should attach
the provider's untouched usage object as `providerUsage`; Warren stores it as received.

Requests, failures, retries (`attempt`, `retryOf`) and cost are separate again.

## Reporting usage

`POST /v1/projects/:id/usage`, by a project owner or member.

```json
{
  "id": "0190a8f0-0000-7000-8000-000000000001",
  "provider": "acme",
  "model": "acme-large",
  "requestId": "req_123",
  "taskId": "0190a8f0-0000-7000-8000-0000000000aa",
  "inputTokens": 1000,
  "outputTokens": 500,
  "cacheReadTokens": 2000,
  "source": "provider_reported",
  "providerUsage": { "any": "provider fields" }
}
```

- `id` is required and is the idempotency key for one invocation. Reporting it again
  changes nothing.
- The provider's `requestId`, when given, is also unique: the same provider request
  under two ids is counted once.
- One revision is allowed: provider-reported numbers replace an earlier estimate with
  the same `id`. Both versions remain in the event log as `warren.usage.recorded` and
  `warren.usage.revised`.
- The record is attributed to the caller. Only a `service` actor may report for another
  actor (`agentId`), and that actor must be in the project.
- Usage of a provider or model nobody registered is still recorded, with no cost.

## Prices

An admin registers providers and models, then loads a catalog:

```
PUT /v1/governor/providers/:provider                 { "name": "..." }
PUT /v1/governor/providers/:provider/models/:model
PUT /v1/governor/catalogs/:version
```

```json
{
  "effectiveFrom": "2026-01-01T00:00:00Z",
  "currency": "USD",
  "sourceNote": "provider pricing page, read 2026-01-02",
  "prices": [
    {
      "provider": "acme",
      "model": "acme-large",
      "inputMicrosPerMTok": 3000000,
      "outputMicrosPerMTok": 15000000,
      "cacheReadMicrosPerMTok": 300000
    }
  ]
}
```

- Prices are integers: millionths of the currency unit per million tokens. Arithmetic is
  exact; the result is rounded half up to a millionth.
- A catalog version is immutable. A price change is a new version with a later
  `effectiveFrom`.
- Usage is priced with the catalog in force when it happened, and the record keeps that
  version. Loading a new catalog does not rewrite earlier estimates.
- If cache tokens were used and the catalog has no cache price for that model, the
  record gets no estimate at all rather than a partial one.

**Warren ships with no prices.** Enter them from the provider's own pricing page and
record where and when you read them in `sourceNote`.

## Reading usage

`GET /v1/projects/:id/usage/summary?from=&to=&groupBy=`, for any project member.
`groupBy` is one of `model`, `agent`, `task`, `provider`, `source`.

Each bucket reports requests, failed requests, each token dimension, estimated cost per
currency, and two warnings: `unpricedRequests` (their cost is missing from the sum) and
`estimatedUsageRequests` (their token counts are local estimates).

## Budgets

A project owner sets limits:

```
PUT /v1/projects/:id/budgets/:budgetId
```

```json
{
  "scope": "agent",
  "scopeRef": "<actor id>",
  "window": "day",
  "metric": "cost",
  "currency": "USD",
  "softLimit": 4000000,
  "hardLimit": 5000000
}
```

- `scope`: `project`, `agent` or `task` (the last two need `scopeRef`).
- `window`: `day`, `week`, `month` (calendar, UTC) or `total`.
- `metric`: `cost` (estimated, in millionths of `currency`) or `tokens` (all token
  dimensions added).
- One budget per combination of target, window and metric.

`GET /v1/projects/:id/budgets` shows each budget with `used`, `reserved`, `remaining`,
the window start, and `unpricedRequests`: usage in scope with no cost estimate, which a
cost budget cannot count.

## Reservations

Before an execution spends, it asks for capacity:

```
POST /v1/projects/:id/reservations
{ "id": "<uuid>", "taskId": "<uuid>", "maxCostMicros": 250000, "currency": "USD",
  "maxTokens": 400000, "ttlSeconds": 900 }
```

- State the **most** the execution may consume, not the expected amount.
- `201` with the reservation, plus `softLimitsCrossed`. `409 budget_exceeded` with
  `denials` naming each budget that refused and how much it had left.
- Every budget that applies (project, the calling agent, the task) must have room. A
  budget whose metric the request leaves out refuses it.
- Report usage with `reservationId` while the execution runs.
- Afterwards `POST .../reservations/:id/settle`, or `.../release` if nothing ran. Unused
  capacity is available again at once. Both are safe to repeat.
- A reservation never settled stops holding capacity after `ttlSeconds`.

When a **task** budget's hard limit is reached by recorded usage, Warren requests
cancellation of that task; the answer to the usage report lists the budgets in
`taskStoppedByBudgets`.

### What a hard limit does and does not do

It refuses new reservations that would not fit, under any concurrency. It does **not**:

- stop a model call made without a reservation;
- account for usage that had no price;
- equal the provider's bill, since it counts estimates.

Keep the provider's own spending limits configured as well.

## Sharing a budget between nodes

A project on one Warren node can defer its budgets to the same project on another node
(ADR 0020). The node that holds the budget is the home node; the others are peers.

On the home node, create a `service` actor for the peer node and make it a member of
the project. On the peer, set `WARREN_UPSTREAM_URL` and `WARREN_UPSTREAM_TOKEN` (that
actor's token), then, as the project's owner:

```
PUT /v1/projects/<peer project>/upstream   { "projectId": "<project id on the home node>" }
GET /v1/projects/<peer project>/upstream   → upstream project and queue counts
```

From then on a reservation on the peer is taken on the home node first and refused if
the home node refuses or does not answer. Usage and closings are forwarded afterwards.
Agents keep talking to their own node; nothing changes for them except the refusals.

What this does not do:

- keep granting while the home node is down;
- know what a peer spent and had not forwarded when it vanished;
- price a model the home node has no price for;
- chain nodes: a peer's upstream must own the budget itself.

Measured on one machine (E8): two peers were never granted more than the limit between
them, and a reservation through a peer took about twice as long as a direct one.

## Pacing model calls

An admin enters what a provider allows, for the whole provider (`*`) or one model:

```
PUT /v1/governor/providers/:provider/limits/:model
{ "requestsPerMinute": 50, "inputTokensPerMinute": 40000, "outputTokensPerMinute": 8000,
  "maxConcurrent": 8, "confidence": "provider_documented",
  "sourceNote": "account limits page, read 2026-12-27" }
```

`confidence` is `provider_documented`, `observed` or `manual_estimate`. State at least
one limit. A provider with no entry is not limited.

Before each model call, the caller asks:

```
POST /v1/governor/providers/:provider/admissions
{ "id": "<uuid>", "projectId": "<uuid>", "model": "acme-large", "priority": "normal",
  "estimatedInputTokens": 3000, "estimatedOutputTokens": 500 }
```

- `200 { "admitted": true, "limited": true }`: go. `limited: false` means Warren knows
  no limits for this provider and is not pacing it.
- `429 { "admitted": false, "retryAfterMs": 4200, "reason": "requests_per_minute" }`,
  also as a `Retry-After` header: wait that long and ask again with the same `id`.

Each answer, and the end of the call, is recorded as a project event
(`warren.admission.admitted`, `.deferred`, `.finished`), so a member can see why a call
waited.

When the call ends:

```
POST /v1/governor/providers/:provider/admissions/:id
{ "outcome": "ok", "inputTokens": 2875, "outputTokens": 412 }
{ "outcome": "rate_limited", "retryAfterMs": 20000 }
```

Real token counts replace the estimates. `rate_limited` closes the gate for everyone for
`retryAfterMs` (the provider's `Retry-After`), or for a backoff that doubles from 1 s to
60 s when the provider gave none.

Priorities are `critical`, `high`, `normal`, `low`, `background`. Each may fill a share
of every limit: 100 %, 95 %, 85 %, 70 % and 50 %. There is no queue.

`GET /v1/governor/providers/:provider/limits` shows the limits, the last minute's
requests and tokens, calls in flight, and any cooldown.

Pacing covers only callers that ask, and is only as accurate as the limits entered.
Experiment E6 measures both cases, and shows that clients which already honour the
provider's `Retry-After` gain little from pacing when few of them share an account.

## Not implemented

- Budgets above the project: organization, workspace, provider account.
- Pacing (provider rate limits) across nodes. Only budgets are shared; each node paces
  its own model calls.
- Allowances: a peer still asks the home node for every reservation.
- Alerts. Soft-limit crossings and refusals are events; nothing notifies anyone.
- Provider accounts as entities, organizations and workspaces. `account` is a free-text
  label on a record.
- Fair shares between projects, and a waiting queue with ordering.
- Subscription quotas (daily or weekly allowances), and reading limits from provider
  response headers automatically.
- Reconciliation with provider billing.
- Batch pricing, tool-use charges, per-request fees.
- Per-provider notes on what is observable. They will be written with the first real
  provider integration, from that provider's documentation.
