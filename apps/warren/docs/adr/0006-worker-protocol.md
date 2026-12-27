# ADR 0006 — Worker protocol: WebSocket with MessagePack frames

- **Status**: Accepted
- **Date**: 2026-12-27

## Problem

Workers run on contributors' machines and cannot accept inbound connections. They need a
long-lived, authenticated, worker-initiated channel for registration, heartbeats,
assignments, progress, cancellation and results, and it must survive reconnects.

## Alternatives

1. gRPC bidirectional streaming with protobuf.
2. WebSocket with MessagePack frames validated by the same schema library as events.
3. HTTP long polling.

## Decision

Option 2, based on experiment E3. Both 1 and 2 worked on Bun and performed within a small
margin of each other for control traffic. WebSocket was chosen because:

- It is built into Bun: no dependency, and the worker client is a few hundred lines.
- Frames are defined with the same schemas as the rest of the contracts, so there is no
  second definition of the same messages.
- The same listener can later serve a dashboard.

The protocol is versioned (`warren.worker.v1` subprotocol and a `protocol` field in the
hello frame) and documented in `docs/workers.md`.

## Trade-offs

- **No transport backpressure on the server.** E3 showed the server queue growing under
  a slow consumer. The protocol therefore bounds what a worker may send: frames are
  capped in size, and a connection whose pending queue passes a limit is closed. Bulk
  output (logs, artifacts) will not travel on this channel.
- gRPC streamed bulk data 1.6 times faster; that workload is excluded by the point above.
- No generated clients for other languages. A worker in another language implements the
  frames by hand from the document.

## Security

The worker authenticates with its own actor token on the upgrade request; only actors of
kind `worker` are accepted. Without TLS the token crosses the network in clear, so
anything beyond loopback needs a TLS-terminating proxy. Short-lived worker credentials
and mTLS remain future work.

## Operation

Connections are held in the memory of one control-plane process. Running several would
need a shared registry; that is not built.

## Migration

gRPC is reconsidered when a worker in another language is needed or bulk streaming moves
onto this channel. The frame contract is transport-independent, as E3's shared interface
showed.
