# Experiments

Each experiment gets one file here with: hypothesis, baseline, variables, environment,
repetitions, metrics, expected result, actual result, interpretation, and the exact
commands to reproduce it. No performance or reliability claim goes into other documents
without one.

## Run

| Id                                  | Question                                                      | Result                                                            |
| ----------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------- |
| [E1](E1-duplicate-delivery.md)      | Does republishing 1000 events cause duplicate effects?        | No: 0 duplicates in 5 runs                                        |
| [E2](E2-broker-restart.md)          | Does a NATS restart under load lose events?                   | No: 0 lost, 0 duplicated in 8 runs. Backlog takes 6–10 s to clear |
| [E3](E3-worker-protocol.md)         | gRPC streaming or WebSocket + MessagePack for workers on Bun? | Both work, small differences. WebSocket chosen (ADR 0006)         |
| [E5](E5-concurrent-reservations.md) | Can concurrent agents reserve past a hard limit?              | No: 0 over the limit in 3000 requests                             |

## Defined, not yet run

| Id  | Hypothesis                                                                                                              | Measure                                                       |
| --- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| E3  | Compare gRPC bidirectional streaming with WebSocket + MessagePack on Bun for worker connections                         | Reconnect time, behaviour under backpressure, p50/p99 latency |
| E4  | Compare candidate agent runtimes on one workload, including interruption, duplicate requests, cancellation and recovery | Bun compatibility, startup time, memory, recovery behaviour   |
| E5  | Concurrent agents reserving from one budget never spend past a hard limit                                               | Spend over limit, reservations leaked                         |
| E6  | Simulated rate-limit and quota-exhaustion responses cause rescheduling without retry storms                             | Retries per request, scheduling delay                         |
