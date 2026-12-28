# ADR 0002 — Event backbone: PostgreSQL outbox to NATS JetStream

- **Status**: Accepted
- **Date**: 2026-12-27

## Problem

Several independent consumers must see every project event, survive disconnects, and
never apply an event twice. Publishing to a broker and writing to a database are two
systems; one can succeed while the other fails.

## Alternatives

1. Publish to NATS from the request handler, then write to PostgreSQL (or the reverse).
2. PostgreSQL only: event table plus `LISTEN/NOTIFY` or polling.
3. Write event and outbox row in one PostgreSQL transaction; a relay publishes to
   JetStream.

## Decision

Option 3. JetStream was chosen for the foundation rather than deferred, to exercise
durable consumers and replay early.

- Stream `WARREN_EVENTS`, file storage, duplicate window of two minutes.
- The relay publishes with `Nats-Msg-Id` set to the event id.
- Consumers are durable pull consumers with explicit acknowledgement. Each records
  `(consumer, event id)` in the same transaction as its handler.

Delivery is at-least-once. Exactly-once is not claimed anywhere.

## Trade-offs

- One more service to run than option 2, before a second consumer exists.
- Events reach the broker after commit, typically within the relay's wake-up, at worst
  its 500 ms poll.
- Broker dedupe only covers the duplicate window; the consumer table covers the rest.
- Experiments E1 and E2 found no duplicate effect and no lost event, on one machine.
  E2 also showed the outbox taking 6 to 10 seconds to clear after a broker restart.

## Security

NATS requires a username and password even on loopback. Browsers and external clients
never receive NATS credentials; they go through the HTTP API.

## Operation

If NATS is down the API keeps accepting events and the outbox grows. Watch the count of
unpublished outbox rows. Run a single relay to keep broker order equal to log order.

## Migration

The stream is created if missing and never altered automatically. PostgreSQL holds the
full history, so a stream can be rebuilt by resetting `outbox.published_at`.
