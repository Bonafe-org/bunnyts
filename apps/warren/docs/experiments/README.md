# Experiments

Each experiment gets one file here with: hypothesis, baseline, variables, environment,
repetitions, metrics, expected result, actual result, interpretation, and the exact
commands to reproduce it. No performance or reliability claim goes into other documents
without one.

## Defined, not yet run

| Id  | Hypothesis                                                                                      | Measure                                                       |
| --- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| E1  | Forcing the relay to republish 1000 events produces zero duplicate handler effects              | Duplicate effects, stream message count                       |
| E2  | Restarting NATS while events are being appended loses no event                                  | Events lost, time until the outbox is empty again             |
| E3  | Compare gRPC bidirectional streaming with WebSocket + MessagePack on Bun for worker connections | Reconnect time, behaviour under backpressure, p50/p99 latency |

E3 decides the worker protocol and blocks the worker lifecycle work.
