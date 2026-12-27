# Experiments

Each experiment gets one file here with: hypothesis, baseline, variables, environment,
repetitions, metrics, expected result, actual result, interpretation, and the exact
commands to reproduce it. No performance or reliability claim goes into other documents
without one.

## Defined, not yet run

| Id  | Hypothesis                                                                                                              | Measure                                                       |
| --- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| E1  | Forcing the relay to republish 1000 events produces zero duplicate handler effects                                      | Duplicate effects, stream message count                       |
| E2  | Restarting NATS while events are being appended loses no event                                                          | Events lost, time until the outbox is empty again             |
| E3  | Compare gRPC bidirectional streaming with WebSocket + MessagePack on Bun for worker connections                         | Reconnect time, behaviour under backpressure, p50/p99 latency |
| E4  | Compare candidate agent runtimes on one workload, including interruption, duplicate requests, cancellation and recovery | Bun compatibility, startup time, memory, recovery behaviour   |
| E5  | Concurrent agents reserving from one budget never spend past a hard limit                                               | Spend over limit, reservations leaked                         |
| E6  | Simulated rate-limit and quota-exhaustion responses cause rescheduling without retry storms                             | Retries per request, scheduling delay                         |

E3 decides the worker protocol and blocks the worker lifecycle work.
