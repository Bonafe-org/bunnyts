# Event contract

## Envelope, version 1

Stored as JSON in PostgreSQL and returned as JSON by the API. Published to NATS as
MessagePack. Both come from one schema, `src/domain/envelope.ts`.

| Field           | Type             | Set by           | Notes                                                                                               |
| --------------- | ---------------- | ---------------- | --------------------------------------------------------------------------------------------------- |
| `specVersion`   | `1`              | server           | Version of this envelope                                                                            |
| `id`            | UUID             | client or server | Idempotency key. Send your own to make retries safe                                                 |
| `type`          | string           | client           | Dotted lowercase, at least two segments: `test.run.finished`                                        |
| `schemaVersion` | integer ≥ 1      | client           | Version of the payload for this `type`                                                              |
| `time`          | RFC 3339         | client or server | When it happened                                                                                    |
| `projectId`     | UUID             | server           | From the URL                                                                                        |
| `actor`         | `{ id, kind }`   | server           | From the token. Cannot be supplied                                                                  |
| `correlationId` | UUID             | client or server | Body, else `x-correlation-id` header, else new                                                      |
| `causationId`   | UUID, optional   | client           | Event that caused this one                                                                          |
| `context`       | object           | client           | Any of `repository`, `commit`, `branch`, `taskId`, `leaseId`, `experimentId`, `agentId`, `workerId` |
| `payload`       | object           | client           | Contract defined by `type` + `schemaVersion`                                                        |
| `provenance`    | object           | client           | Any of `tool { name, version }`, `machine`, `executionId`                                           |
| `traceparent`   | string, optional | server           | From the request header, if well formed                                                             |

Unknown fields are rejected. Requests are limited to 256 KiB: events reference
artifacts, they do not contain them.

## Rules

- A repeated `id` in the same project returns the first stored event with
  `duplicate: true`, even if the second body differs.
- A repeated `id` in a different project is a `409`.
- Types under `warren.` are reserved for events Warren writes itself.
- A payload change that old readers cannot handle needs a new `schemaVersion`.

## Events Warren emits

All are schema version 1.

| Type                                                       | Payload                                                                                                          |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `warren.project.created`                                   | `{ slug }`                                                                                                       |
| `warren.membership.set`                                    | `{ actorId, role, previousRole }`                                                                                |
| `warren.project.repository_set`                            | `{ repository, previous }`                                                                                       |
| `warren.task.created`                                      | `{ kind, requiredLabels, proposed, session?, parentTaskId? }`; `session` is the creator's `{ tool, id, label? }` |
| `warren.task.approved`, `.rejected`                        | `{ proposedBy, note }`, attributed to the person who decided                                                     |
| `warren.task.leased`                                       | `{ attempt, sessionId }`: the attempt and the worker connection it went to                                       |
| `warren.task.started`                                      | `{ attempt }`                                                                                                    |
| `warren.task.progress`                                     | `{ attempt, message, percent }`                                                                                  |
| `warren.task.succeeded`                                    | `{ attempt }`                                                                                                    |
| `warren.task.failed`                                       | `{ attempt, error }`                                                                                             |
| `warren.task.requeued`                                     | `{ attempt, reason }`                                                                                            |
| `warren.task.lease_expired`, `.lease_released` and similar | `{ attempt }`                                                                                                    |
| `warren.task.cancel_requested`                             | `{}` or the reason, such as `{ reason: "task_budget_exhausted", budgets }`                                       |
| `warren.task.cancelled`                                    | `{ by }`                                                                                                         |
| `warren.intervention.message`                              | `{ to, text }`, attributed to the person who sent it; `to` names the project, a member or a task                 |
| `warren.worker.connected`                                  | `{ sessionId, labels, slots, replacedSessionId }`, in each of its projects                                       |
| `warren.worker.disconnected`                               | `{ sessionId, reason }`                                                                                          |
| `warren.admission.admitted`                                | The call (provider, model, priority, estimates) and `limited`                                                    |
| `warren.admission.deferred`                                | The call, `reason` and `retryAfterMs`; one per time it was asked                                                 |
| `warren.admission.finished`                                | `{ admissionId, provider, model, outcome, inputTokens, outputTokens, cooldownMs }`                               |
| `warren.usage.recorded`                                    | The usage record                                                                                                 |
| `warren.usage.revised`                                     | The usage record after provider numbers replaced an estimate                                                     |
| `warren.federation.upstream_set`                           | `{ upstreamProjectId, previous }`                                                                                |
| `warren.budget.set`                                        | `{ budget, previous }`                                                                                           |
| `warren.reservation.granted`                               | `{ reservation, softLimitsCrossed }`                                                                             |
| `warren.reservation.denied`                                | `{ reservationId, denials }`                                                                                     |
| `warren.reservation.settled`, `.released`                  | `{ reservation, actualCostMicros, actualTokens }`                                                                |
| `warren.knowledge.observed`                                | `{ knowledge }`                                                                                                  |
| `warren.knowledge.evidence_added`                          | `{ knowledgeId, evidence }`                                                                                      |
| `warren.knowledge.proposed`                                | `{ knowledgeId }`                                                                                                |
| `warren.knowledge.verified`, `.rejected`                   | `{ knowledgeId, note }`                                                                                          |
| `warren.knowledge.superseded`                              | `{ knowledgeId, by }`                                                                                            |
| `warren.experiment.planned`                                | `{ experiment }`                                                                                                 |
| `warren.experiment.started`                                | `{ experimentId }`                                                                                               |
| `warren.experiment.completed`                              | `{ experimentId, hypothesisHeld, repetitions, fewerRepetitionsThanPlanned }`                                     |
| `warren.experiment.abandoned`                              | `{ experimentId, note }`                                                                                         |
| `warren.repository.indexed`                                | `{ repositoryId, snapshotId, commit, files }`; `files` is a count per change                                     |

A message from a person is an event since
[ADR 0026](adr/0026-human-interventions.md). Only a person's token can cause one, so a
reader can tell it from text written by an agent.

Worker connections and the pacing of model calls are events since
[ADR 0016](adr/0016-connection-and-pacing-events.md). Heartbeats and lease renewals are
not, and neither are refused logins or rate limiting, which are in the server log.

## Subjects

`<prefix>.v1.<projectId>.<type>`, prefix `warren` by default. One stream,
`WARREN_EVENTS`, captures `<prefix>.v1.>`. Headers: `Nats-Msg-Id` (event id),
`Warren-Correlation-Id`, and `traceparent` when present.

## Consuming

Use `startConsumer` from `src/events/consume.ts`. Give each consumer its own durable
name; the name is also its dedupe key. Do database writes through the transaction the
handler receives.

- **History.** A consumer created later starts from the beginning of the stream.
- **Failures.** A handler error rolls back and the event is redelivered after a delay.
  After `maxDeliveries` (5 by default) the event is recorded in `dead_event` with the
  error and skipped, so one bad event does not block the ones behind it.
  `retryDeadEvents(sql, consumer)` queues those events again once the cause is fixed.
- **Undecodable messages** are terminated at once.
- **Replay.** `replay(sql, { projectId, afterSeq })` queues stored events for publication
  again, for example after a stream was lost. PostgreSQL keeps events for the
  retention period, 30 days by default (ADR 0019); replay reaches back that far.

## Measurements

Recorded through the OpenTelemetry metrics API; no-ops until an SDK is registered.

| Instrument                  | Meaning                                   |
| --------------------------- | ----------------------------------------- |
| `warren.relay.latency`      | Event commit to publication on the broker |
| `warren.consume.latency`    | Event time to end of a consumer's handler |
| `warren.consume.failures`   | Handler errors                            |
| `warren.consume.dead`       | Events set aside                          |
| `warren.consume.duplicates` | Redeliveries skipped                      |

`GET /readyz` also reports how many events wait in the outbox and the age of the oldest.
