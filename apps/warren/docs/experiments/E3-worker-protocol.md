# E3 — Worker protocol: gRPC streaming or WebSocket + MessagePack

- **Date**: 2026-12-27
- **Status**: Run. Both work on Bun; differences are small. Decision in ADR 0006.

## Question

Which transport should carry the long-lived, worker-initiated connection to the control
plane on Bun 1.5: gRPC bidirectional streaming (`@grpc/grpc-js`, protobuf) or the
built-in WebSocket with MessagePack frames?

## Method

Script: `experiments/e3/run.ts`. Both transports implement one interface
(`experiments/e3/transport.ts`) and carry the same frame, `{ kind, seq, body }`. The
server runs in a child process; the driver is the worker side. Per repetition and
transport, on a fresh server:

1. **First connect**: client start to first acknowledged hello.
2. **Round trips**: 5000 sequential pings on one stream.
3. **Concurrency**: 100 connections, 200 round trips each, at once.
4. **Streaming**: 200 000 frames of 256 bytes, to a server that only counts, then to one
   that handles frames in order and pauses 1 ms every 20 frames.
5. **Failure**: kill the server with SIGKILL, restart it after 1 s; the client retries
   every 100 ms.

- Repetitions: 5 per transport, alternating.
- Environment: one Windows 11 laptop, Bun 1.5.0, loopback, no TLS.
- `@grpc/grpc-js` 1.14.7, `@grpc/proto-loader` 0.8.1, `msgpackr` 2.1.6.

## Result

Median of 5 (min – max). All 200 000 frames arrived in every run on both.

| Measure                           | WebSocket + MessagePack  | gRPC                     |
| --------------------------------- | ------------------------ | ------------------------ |
| First connect                     | 7.6 ms (6.2 – 176.5)     | 10.4 ms (9.2 – 23.1)     |
| Round trip p50                    | 0.039 ms                 | 0.055 ms                 |
| Round trip p99                    | 0.112 ms (0.095 – 0.721) | 0.194 ms (0.183 – 0.268) |
| 100 connections, p99              | 3.2 ms (2.9 – 73.1)      | 4.2 ms (3.9 – 4.7)       |
| 100 connections, round trips/s    | 65 400 (11 200 – 76 000) | 56 300 (50 900 – 62 800) |
| Streaming, frames/s               | 117 600                  | 189 000                  |
| Server peak memory, fast consumer | 81 MB                    | 104 MB                   |
| Slow consumer, time to finish     | 14.5 s                   | 16.0 s                   |
| Server peak memory, slow consumer | 259 MB (250 – 281)       | 187 MB (181 – 193)       |
| Notice dead server                | 13 ms                    | 11 ms                    |
| Restart to reconnected            | 104 ms                   | 115 ms (106 – 670)       |
| Client memory at end              | 84 MB                    | 89 MB                    |

One WebSocket repetition was an outlier across several measures (first connect 176 ms,
p99 73 ms), which looks like machine noise rather than a property of the transport.

## Interpretation

- Both run correctly on Bun, including HTTP/2 streaming, kill and reconnect.
- For request/response traffic the two are equivalent for our purposes; the differences
  are tens of microseconds.
- gRPC streams bulk data about 1.6 times faster.
- **Backpressure differs.** Bun's WebSocket server delivers messages as they arrive and
  cannot pause a socket, so in-order handling needs a queue that grows when the consumer
  is slow (259 MB against 187 MB here). gRPC's stream pauses the sender, though its
  memory still rose under the slow consumer.
- WebSocket needs no dependency and no second schema language.

## Not covered

- TLS, real networks, latency or packet loss, proxies that mishandle either protocol.
- Workers written in other languages.
- Connections that stay idle for hours.

## Reproduce

```sh
bun experiments/e3/run.ts 5
```
