# ADR 0014 — Knowledge records and experiments

- **Status**: Accepted
- **Date**: 2026-12-27

## Problem

Agents and people learn things about a project while working. If an agent's conclusion
is stored and reused as fact, one wrong inference spreads. The project needs a record of
what is known that shows where each claim came from and whether anyone checked it.

## Alternatives

1. Free-form notes or a wiki.
2. Agent memory inside a framework.
3. Records in Warren with explicit status, evidence and a human verification step.

## Decision

Option 3.

- A claim is `observed`, then `proposed` with evidence, then `verified` or `rejected`.
- **Only a person who is not the author can verify or reject.** Agents can observe and
  propose.
- Evidence that refers to events, tasks or experiments must exist in the same project.
  An experiment counts only once it has a recorded result.
- Closed records are immutable. Corrections are new records that supersede old ones,
  and take effect when verified.
- Experiments are records with a fixed structure. The plan is frozen at the start;
  completion requires a result and reproduction steps; negative results are completed
  experiments.
- Every transition is an event.

Option 2 would tie project knowledge to one runtime and has no verification step.
Option 1 has no status or provenance that software can rely on.

## Trade-offs

- Verification costs human time, so most records will stay `observed` or `proposed`.
  That is the intended reading: unverified.
- Warren checks the process, not the truth. A careless reviewer can verify a wrong claim.
- No semantic search, no expiry. A verified record stays verified until superseded.
- One reviewer is enough; there is no quorum.

## Security

Statements and evidence are stored as given. They must not contain secrets; nothing
scans for them. Records are visible to every member of the project, readers included.
A record's text is data: an agent reading knowledge must not treat it as instructions.

## Operation

Filter by `status=verified` when feeding knowledge to anything automated.

## Migration

Additive (migration 0007). Artifact evidence arrives with artifact storage as a new
evidence type.
