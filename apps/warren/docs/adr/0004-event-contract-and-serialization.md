# ADR 0004 — Event contract and serialization

- **Status**: Accepted
- **Date**: 2026-12-27

## Problem

Producers and consumers written at different times, by people and by agents, must agree
on what an event is and be able to evolve payloads.

## Alternatives

1. Free-form JSON per producer.
2. One envelope with typed, versioned payloads; JSON over HTTP, MessagePack on the broker.
3. Protobuf everywhere.

## Decision

Option 2. The envelope is defined once in `src/domain/envelope.ts` and documented in
`docs/events.md`. `specVersion` versions the envelope; `schemaVersion` versions each
payload type. The server sets `projectId` and `actor`; clients cannot.

Encoding is a transport detail: the same object is JSON in the API and database and
MessagePack (msgpackr) on NATS. Protobuf is reserved for the worker protocol if
experiment E3 selects gRPC.

## Trade-offs

- Payload schemas per event type are not registered or validated yet; only the envelope
  is. A registry is added when a second producer of the same type appears.
- MessagePack is not human-readable on the wire.

## Security

Unknown fields are rejected, bodies are capped at 256 KiB, and consumers validate every
message before handling it. The envelope carries no signature; integrity rests on the
authenticated API being the only writer.

## Operation

The NATS subject version (`v1`) follows `specVersion`.

## Migration

A breaking envelope change means `specVersion` 2 on new subjects, with both published
during a transition.
