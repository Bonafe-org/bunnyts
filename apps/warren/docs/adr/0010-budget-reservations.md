# ADR 0010 — Budget reservation and enforcement

- **Status**: Accepted
- **Date**: 2026-12-27

## Problem

Several agents working in one project can each look at the remaining budget, each decide
there is room, and together overspend. Limits must hold under concurrency, and must be
honest about what they cannot guarantee.

## Alternatives

1. Check the remaining budget before each call, with no reservation.
2. Transactional reservations: set aside the maximum an execution may consume, then
   settle against what it actually used.
3. Enforce in a proxy in front of the model providers.

## Decision

Option 2.

- **Budgets** belong to a project and apply to the whole project, one agent or one task,
  per calendar window (day, week, month in UTC) or in total. A budget measures either
  estimated cost in one currency or tokens, with a hard limit and an optional soft one.
- **Reserving** locks every applicable budget, in a fixed order, and grants only if all
  have room. The amount is the execution's stated maximum, not its expected use.
- **A budget whose metric the request does not state refuses it.** An execution without
  a ceiling cannot be shown to fit.
- **While open**, a reservation counts at the larger of its ceiling and what was spent
  under it. **Once settled or released**, only recorded usage counts, so the unused part
  is available again. Open reservations stop counting when they expire.
- **Soft limits** never block; crossing one is reported in the answer and the event.
- **Task budgets** also act on recorded usage: when a task's usage reaches its hard
  limit, Warren requests cancellation of the task as the `warren-system` actor.
- Everything is recorded as events: budget changes, grants, refusals with reasons,
  settlements.

## Trade-offs

- **Cooperative.** Only executions that reserve first are limited. A model call made
  without asking is not stopped; it shows up in usage afterwards if it is reported.
- **Estimates, not bills.** Cost budgets count estimated cost. Unpriced usage is not
  counted and is reported as `unpricedRequests`. Warren therefore bounds what it
  authorizes, not what a provider charges; provider-side spending limits remain the
  second line.
- Reservations on one budget are serialised (experiment E5: roughly 150 to 230 per
  second), which suits one reservation per execution.
- Scopes above the project (organization, workspace, provider account) do not exist.
- Overspending a reservation is recorded and counted, not prevented.

## Security

Only project owners set budgets, so an agent cannot raise its own limit. A reservation
can be closed by its holder or a service actor. Usage can only be attributed to a
reservation held by the same agent.

## Operation

Give long executions a `ttlSeconds` that covers them; an expired reservation frees its
capacity even if the execution is still running. Watch refusals
(`warren.reservation.denied`) and `unpricedRequests`.

## Migration

Additive (migration 0005). Higher scopes would be new values of `scope` with their own
references.
