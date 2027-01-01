# Architecture

This describes what is implemented. Planned work is listed at the end and marked as such.

## Shape

One Bun process and two infrastructure services.

```
HTTP client ──► API ──► PostgreSQL   state + event_log + outbox, one transaction
worker ◄─WebSocket─► hub ──┘ │
                       outbox relay ──► NATS JetStream ──► durable consumers
                                                           (dedupe on event id)
```

Workers connect outward over WebSocket; tasks are assigned through leases held in
PostgreSQL. See [workers.md](workers.md).

- **PostgreSQL is the source of truth.** An event and the state change it describes
  commit together. NATS distributes events; it never decides anything.
- **Delivery is at-least-once.** Nothing here claims exactly-once delivery. Duplicates
  are made harmless at three points:
  1. `event_log.id` is unique, so a retried request stores nothing.
  2. The relay publishes with `Nats-Msg-Id = event id`, so a relay retry inside the
     broker's two-minute duplicate window stores nothing.
  3. Each consumer records `(consumer, event id)` in the same transaction as its
     handler's writes, so a redelivery is acknowledged without running the handler.
- **Effects outside the database can still repeat.** A handler that calls another
  system must make that call idempotent on the event id.

## Modules

| Path                         | Responsibility                                                                |
| ---------------------------- | ----------------------------------------------------------------------------- |
| `src/config.ts`              | Environment parsing; refuses to start on bad input                            |
| `src/domain/`                | Actor, project and envelope contracts                                         |
| `src/db/`                    | Versioned SQL migrations and their runner                                     |
| `src/auth.ts`                | Token hashing, authentication, project roles                                  |
| `src/events/publish.ts`      | Append to the log and outbox                                                  |
| `src/events/relay.ts`        | Outbox to JetStream                                                           |
| `src/events/broker.ts`       | Connection, stream, encoding                                                  |
| `src/events/consume.ts`      | Durable consumer with dedupe                                                  |
| `src/tasks/`, `src/workers/` | Tasks, leases, the worker hub and the worker client                           |
| `src/governor/`              | Usage ledger, price catalogs, budgets, reservations, admission of model calls |
| `src/knowledge/`             | Knowledge records and experiments                                             |
| `src/repository/`            | Repository index: files, symbols, imports, and the questions asked of them    |
| `src/http/app.ts`            | Routes                                                                        |
| `src/telemetry.ts`           | JSON logs, spans                                                              |

## Ordering

Appends take a per-project advisory lock, so within a project `seq` order is commit
order and a reader paging by `seq` cannot miss a late commit. There is no ordering
across projects. The relay publishes in `seq` order; if several relays run, order on
the broker is not guaranteed, so run one.

## Identity

Four actor kinds: human, agent, worker, service. An agent is its own actor with its own
token and memberships; it does not inherit anything from the human who started it.

Tokens are random, shown once, and stored as SHA-256. Lookup is by hash. A token can
carry an expiry, and an actor's other tokens can be revoked when a new one is issued.
Every such change is written to the identity audit trail in the same transaction.

## Known limits

- Worker connections are held in one process's memory; a second control-plane process
  is not supported.
- Task scheduling is oldest-first, with no priorities or fairness between projects.
- Workers are not isolated. Handlers run with the worker process's own rights.
- Budgets and pacing are cooperative: they bind callers that reserve and ask first.
  Costs are estimates from entered list prices, never a bill (see governor.md).
- Actor and token changes are kept in an audit trail of their own (ADR 0018), not in
  the event log: events belong to a project and actors do not. Nothing is published to
  the broker for them. Revoking, disabling or expiry closes a worker's open
  connections.
- Rate limits (failed authentication, and all requests) are per address, per process
  and in memory (ADR 0015).
- A linked GitHub account is checked once, when it is linked (ADR 0027). A token
  revoked or an account renamed afterwards changes nothing here.
- Browser pages can call the API only from origins listed at start (ADR 0029). The
  worker WebSocket is not open to them.
- The relay polls (500 ms) and is woken by local appends. A second API process would
  rely on the poll.
- Events are kept 30 days by default, in PostgreSQL and on the broker (ADR 0019).
  Older history is gone unless it was still unpublished, set aside by a consumer or
  cited as evidence. State tables are never trimmed.
- The integration with a registered OpenTelemetry SDK is untested; spans are no-ops
  without one. The `traceparent` header is stored on the event and forwarded to the
  broker as is.

## Planned, not implemented

Roughly in order:

1. Per-execution credentials and tool permissions for agents, then container isolation
   for tools that run code (ADR 0012).
2. Artifact storage (S3-compatible), and artifacts as evidence.
3. Resource Governor, stages D and E: routing, caching, forecasting. Each needs
   measurements from the stage before it.

Two rules hold throughout. The core never depends on an agent framework: adapters live
outside it and use the public API. A generic adapter interface is extracted only after a
second real adapter exists. The first adapter is `apps/warren-langgraph` (ADR 0011).
