# Knowledge and experiments

How a project records what it has learned, and how far each claim has been checked.

## Status

Implemented: knowledge records with evidence and a verification step, and structured
experiment records. Not implemented: search by meaning, artifacts attached to evidence,
automatic use of knowledge by agents, expiry or re-verification of old records.

## Knowledge records

A record is one claim about the project, who made it, what it rests on, and its status.

| Status       | Meaning                                      | Who can set it                         |
| ------------ | -------------------------------------------- | -------------------------------------- |
| `observed`   | Someone noticed it. Nothing has been checked | Any owner or member, agents included   |
| `proposed`   | Put forward for checking. Has evidence       | Any owner or member                    |
| `verified`   | A person looked at the evidence and agrees   | A human member who is not the author   |
| `rejected`   | A person looked and does not agree           | A human member who is not the author   |
| `superseded` | Replaced by a newer verified record          | Happens when the newer one is verified |

An agent can observe and propose. It cannot verify, and nobody verifies their own
claim. Treat anything that is not `verified` as unconfirmed.

```
POST /v1/projects/:id/knowledge
{ "id": "<uuid>", "statement": "Builds fail when the cache is cold",
  "tags": ["build"], "taskId": "<uuid>",
  "evidence": [ { "type": "task", "ref": "<uuid>", "note": "failed three times" } ] }

POST /v1/projects/:id/knowledge/:kid/evidence   { "evidence": [ ... ] }
POST /v1/projects/:id/knowledge/:kid/propose
POST /v1/projects/:id/knowledge/:kid/verify     { "note": "reproduced on a clean runner" }
POST /v1/projects/:id/knowledge/:kid/reject     { "note": "could not reproduce" }
GET  /v1/projects/:id/knowledge?status=verified&tag=build
GET  /v1/projects/:id/knowledge/:kid
```

Evidence types:

| Type         | `ref`         | Checked                                                                     |
| ------------ | ------------- | --------------------------------------------------------------------------- |
| `event`      | Event id      | Must be an event of this project                                            |
| `task`       | Task id       | Must be a task of this project                                              |
| `experiment` | Experiment id | Must be in this project; must be completed before the claim can be verified |
| `url`        | A URL         | Format only. Warren does not fetch it                                       |
| `note`       | Free text     | Nothing                                                                     |

Rules:

- `id` is the idempotency key; recording it again changes nothing.
- A claim needs at least one piece of evidence to be proposed.
- A decision needs a note saying why.
- A closed record (`verified`, `rejected`, `superseded`) does not change. To correct
  verified knowledge, record a new claim with `supersedes`; the old record becomes
  `superseded` only when the new one is verified.
- Every step is an event (`warren.knowledge.*`), so the history of a claim is in the
  project's event log.

Warren checks that evidence exists and who decided. It does not judge whether the
evidence supports the claim; that is the reviewer's job.

## Experiments

An experiment record has the same fields as the files in `docs/experiments/`:
hypothesis, baseline, variables, environment, metrics, expected result, planned
repetitions; then repetitions run, result, interpretation, the steps to reproduce it,
and whether the hypothesis held.

```
PUT  /v1/projects/:id/experiments/:eid            the plan
POST /v1/projects/:id/experiments/:eid/start
POST /v1/projects/:id/experiments/:eid/complete   { "repetitions": 5, "result": "...",
                                                    "interpretation": "...", "reproduce": "...",
                                                    "hypothesisHeld": true }
POST /v1/projects/:id/experiments/:eid/abandon    { "note": "..." }
GET  /v1/projects/:id/experiments
GET  /v1/projects/:id/experiments/:eid
```

Rules:

- The plan can be revised until the experiment starts. After that the hypothesis and
  the expected result are fixed, so they cannot be adjusted to fit the outcome.
- Completing requires a result, an interpretation, reproduction steps and the number of
  repetitions actually run. Fewer repetitions than planned is allowed and flagged in the
  event.
- A hypothesis that did not hold is a completed experiment with `hypothesisHeld: false`,
  not a failure to hide.
- A completed experiment does not change.

Warren stores what it is told. It does not run the experiment or check the numbers.
