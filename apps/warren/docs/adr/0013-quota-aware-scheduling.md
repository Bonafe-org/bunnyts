# ADR 0013 — Provider-aware admission of model calls

- **Status**: Accepted. Admission decisions are also recorded as events since ADR 0016.
- **Date**: 2026-12-27

## Problem

Providers limit requests and tokens per minute and concurrent calls. Many agents sharing
one provider account hit those limits together, each retries on its own, and the
retries make it worse. Warren does not make the model calls, so it cannot queue them;
it can only tell callers when to go.

## Alternatives

1. Leave it to each client's retry logic.
2. A proxy in front of the providers that queues requests.
3. Admission control: callers ask Warren before each call and are told to go or to wait.

## Decision

Option 3.

- **Limits are entered by an operator** per provider, optionally per model: requests,
  input tokens and output tokens per minute, and concurrent calls. Each entry records
  where the numbers came from (`provider_documented`, `observed`, `manual_estimate`).
  Warren never invents a limit or a reset time: a provider with no entry is not limited,
  and the answer says so.
- **A sliding one-minute window** of admitted calls is kept in PostgreSQL. Admissions
  for one provider and model are serialised on the limit row, so concurrent requests
  cannot overfill it.
- **Estimates first, real numbers after.** A call is admitted on its estimated size and
  corrected with the provider's reported tokens when it finishes.
- **Priority classes instead of a queue.** Each class may fill only a share of every
  limit (background 50 %, low 70 %, normal 85 %, high 95 %, critical 100 %), so lower
  classes stop first and higher ones keep room.
- **The provider's word wins.** When a call comes back rate-limited, the gate closes for
  every caller for the time the provider asked (`Retry-After`), or for an exponential
  backoff (1 s doubling to 60 s) when it did not say.
- **Refusals carry a wait time with random spread**, and are returned as HTTP 429 with
  `Retry-After`, so callers do not all come back at once.

Option 2 was rejected for the same reason as in ADR 0008: it puts Warren in the path of
every model call and couples it to provider APIs.

## Trade-offs

- **Cooperative.** A caller that does not ask is neither paced nor counted, and uses up
  capacity Warren believes is free.
- **Only as good as the entered limits.** Experiment E6 measures what happens when they
  are wrong.
- No fairness between projects: one busy project can fill the window. Shares per
  project need measurements of real contention first.
- No waiting queue and no ordering guarantee: among callers told to wait, whoever
  returns first goes first.
- Subscription-style quotas (daily or weekly allowances with no API to read them) are
  not modelled.
- One admission is one database transaction; per-call overhead is a round trip to
  Warren.

## Security

Only admins set limits. Only writers of the named project are admitted, and only the
caller can finish its own admission. Nothing here rotates accounts or keys to get
around a provider's limit; when the limit is reached, callers wait.

## Operation

Enter limits from the provider's documentation or account page, and note the source.
`GET /v1/governor/providers/:id/limits` shows each limit with the last minute's use and
any cooldown. Old admissions are pruned every five minutes.

## Migration

Additive (migration 0006). Project shares and longer quota windows would be new columns
and a wider window query.
