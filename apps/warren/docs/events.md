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

| Type                     | Version | Payload                           |
| ------------------------ | ------- | --------------------------------- |
| `warren.project.created` | 1       | `{ slug }`                        |
| `warren.membership.set`  | 1       | `{ actorId, role, previousRole }` |

## Subjects

`<prefix>.v1.<projectId>.<type>`, prefix `warren` by default. One stream,
`WARREN_EVENTS`, captures `<prefix>.v1.>`. Headers: `Nats-Msg-Id` (event id),
`Warren-Correlation-Id`, and `traceparent` when present.

## Consuming

Use `startConsumer` from `src/events/consume.ts`. Give each consumer its own durable
name; the name is also its dedupe key. Do database writes through the transaction the
handler receives. Messages that fail to decode are terminated, not retried.
