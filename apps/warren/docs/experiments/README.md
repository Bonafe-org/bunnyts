# Experiments

Each experiment gets one file here with: hypothesis, baseline, variables, environment,
repetitions, metrics, expected result, actual result, interpretation, and the exact
commands to reproduce it. No performance or reliability claim goes into other documents
without one.

## Run

| Id                                  | Question                                                                         | Result                                                                                                                                                                              |
| ----------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [E1](E1-duplicate-delivery.md)      | Does republishing 1000 events cause duplicate effects?                           | No: 0 duplicates in 5 runs                                                                                                                                                          |
| [E2](E2-broker-restart.md)          | Does a NATS restart under load lose events?                                      | No: 0 lost, 0 duplicated in 8 runs. Backlog takes 6–10 s to clear                                                                                                                   |
| [E3](E3-worker-protocol.md)         | gRPC streaming or WebSocket + MessagePack for workers on Bun?                    | Both work, small differences. WebSocket chosen (ADR 0006)                                                                                                                           |
| [E4](E4-agent-runtimes.md)          | Which agent runtime gets the first adapter, and does it run on Bun?              | LangGraph.js: ran on Bun, resumed after a process kill. It repeats the interrupted step and does not stop two runners (ADR 0011)                                                    |
| [E5](E5-concurrent-reservations.md) | Can concurrent agents reserve past a hard limit?                                 | No: 0 over the limit in 3000 requests                                                                                                                                               |
| [E6](E6-rate-limits.md)             | Does asking Warren before each model call avoid provider rate-limit responses?   | Yes: 0 refusals against 16 (clients honouring Retry-After) and about 160 (backoff only), but 12–14 s slower than the former                                                         |
| [E7](E7-restore-rehearsal.md)       | Is a restored backup complete and usable, and can it refill an empty broker?     | Yes in 9 runs: 25 tables identical, no migration needed, old tokens work. Replaying before the relay starts puts every event in the stream once; replaying after it left duplicates |
| [E8](E8-budget-federation.md)       | Do nodes that share one node's budget stay within it, and what does asking cost? | Yes in 5 runs: nothing over the limit, the owner ends with exactly what was spent; a reservation through a peer takes about twice a direct one                                      |
| [E9](E9-compute-backends.md)        | How long do the compute workloads take, per backend?                             | With 16 files open at once, TypeScript hashes 1000 files in about 40 ms and searches 1266 in about 60 to 70 ms. Blood, on `content.hash` only, is slower than that                  |
| [E10](E10-context-selection.md)     | Does selection from the index find the files a question needs, in 2000 tokens?   | Questions that name something in the code: 10 of 10. In plain words: 6 of 10 by names, 7 with paths, 8 with a search of contents. The later runs are not clean tests                |
| [E11](E11-native-integration.md)    | Is a process per request the bottleneck for the native backend?                  | No: about 6 ms a request. WebAssembly cannot read files on Blood's WASI target; a shared library was not built. Neither adopted                                                     |
| [E12](E12-container-overhead.md)    | What does a container per execution cost?                                        | About one second per execution on Docker Desktop, nearly all of it calls to the engine; nothing left behind                                                                         |
