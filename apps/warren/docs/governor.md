# Resource Governor

The part of Warren that accounts for AI consumption. It works at the model-invocation
boundary and does not depend on any agent framework.

## Status

**Stages A and B are implemented.** Warren records usage that is reported to it,
estimates its cost, and enforces budgets on executions that reserve before they spend.
It does not yet schedule, route or forecast anything.

| Stage            | Scope                                                                                    | State       |
| ---------------- | ---------------------------------------------------------------------------------------- | ----------- |
| A — Visibility   | Provider and model registry, price catalogs, usage ledger, estimated cost, usage summary | Implemented |
| B — Protection   | Budgets, reservations, hard and soft limits, safe cancellation                           | Planned     |
| C — Scheduling   | Provider rate limits, priorities, backoff, quota-aware queues                            | Planned     |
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

## Not implemented

- Budgets above the project: organization, workspace, provider account.
- Alerts. Soft-limit crossings and refusals are events; nothing notifies anyone.
- Provider accounts as entities, organizations and workspaces. `account` is a free-text
  label on a record.
- Rate-limit and quota tracking, subscription quotas.
- Reconciliation with provider billing.
- Batch pricing, tool-use charges, per-request fees.
- Per-provider notes on what is observable. They will be written with the first real
  provider integration, from that provider's documentation.
