# Readiness

An honest account of what Warren is today. Date: 2026-12-30.

**Warren is a working prototype on one development machine. It has not been deployed,
has had no security review, and has no users.**

## What exists and is tested

Tested means automated tests against real PostgreSQL and NATS on one laptop, including
failure cases (duplicates, restarts, disconnections, concurrency).

| Area                                                                       | State                                                                             |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Identity, tokens (issue, expire, rotate, disable), project roles           | Implemented, tested                                                               |
| Audit trail of actor and token changes (ADR 0018)                          | Implemented, tested                                                               |
| Credential handling, limits, TLS, execution credentials (ADR 0015)         | Implemented, tested on one machine                                                |
| Browser access from listed origins (ADR 0029)                              | Implemented, tested; tried by hand in one browser                                 |
| Messages from a person, as events (ADR 0026)                               | Implemented, tested; not delivered into executions                                |
| GitHub identity of people and agents (ADR 0027)                            | Implemented, tested against a stand-in for GitHub; never re-checked after linking |
| Event log, outbox, JetStream relay, durable consumers, replay, dead events | Implemented, tested                                                               |
| Tasks, leases with fencing, cancellation, reconnection                     | Implemented, tested                                                               |
| Worker protocol (WebSocket + MessagePack) and client                       | Implemented, tested                                                               |
| Usage ledger and cost estimates                                            | Implemented, tested                                                               |
| Budgets and reservations                                                   | Implemented, tested                                                               |
| Pacing against provider rate limits                                        | Implemented, tested with a simulated provider only                                |
| Knowledge records and experiments                                          | Implemented, tested                                                               |
| LangGraph.js adapter                                                       | Implemented, tested with a scripted model only                                    |
| Compute contract and worker (ADR 0021), one capability                     | Implemented, tested; Blood backend for one capability                             |
| Repository index: storage, ingest protocol, read routes (ADR 0022)         | Implemented, tested                                                               |
| Agent tools over the index, execution read scope (ADR 0023)                | Implemented, tested with a scripted model only                                    |
| Context selection from the index (ADR 0024)                                | Implemented; finds named code and paths, weak on plain words (E10)                |

## Measured

Each has a file in `docs/experiments/` with method, numbers and limits.

| Experiment | Finding                                                                                     |
| ---------- | ------------------------------------------------------------------------------------------- |
| E1         | Republished events cause no duplicate effects                                               |
| E2         | A broker restart or outage under load loses nothing; backlog clears in 6 to 10 s            |
| E3         | gRPC and WebSocket both work for workers on Bun; WebSocket chosen                           |
| E4         | LangGraph.js runs on Bun and resumes after a process kill; it repeats the interrupted step  |
| E5         | Concurrent reservations never exceed a hard limit                                           |
| E6         | Pacing avoids provider rate-limit responses that uncoordinated clients cause                |
| E7         | A restored backup is complete and usable, and refills an empty broker (small data only)     |
| E8         | Two nodes sharing a third node's budget never exceed it; the owner ends with what was spent |
| E12        | A container per execution adds about one second on Docker Desktop                           |
| E13        | gVisor adds about 5 ms to starting one on Linux, 50 to 70 ms with four at once              |

All on one machine, over loopback. None of it says anything about a network, several
machines, or sustained load.

## Not verified

- Anything across machines or a real network: latency, partitions, TLS, proxies.
- The Blood compute backend beyond one capability and one Windows machine. Its speed
  was compared with TypeScript on that machine only (E9, E11).
- The repository indexer on anything but this repository (about 1300 files) and small
  fixtures, or on Linux and macOS. Search and impact have not been timed at any size.
- A real model provider: no paid call has been made. Token mapping, rate-limit headers
  and prices are untested against real responses.
- OpenTelemetry export with a registered SDK.
- Backup and restore beyond a few thousand rows, or with writes during the dump (E7).
- Sustained load, large event logs, long-running tasks.
- More than one control-plane process on one database (known not to work). Separate
  nodes sharing a budget work on one machine (E8); not tried across machines.
- A node stopping in the middle of federated work, measured rather than simulated.

## Missing before production use

1. An independent security review. Warren's own tests cover credential leaks,
   guessing, flooding and encrypted connections (ADR 0015), on one machine.
2. Isolation for hostile code, attacked by someone else. Commands run in a container per
   execution with no network (ADR 0025), and a profile can put them on gVisor's kernel
   instead of the host's (ADR 0030, Linux engines only). The restrictions are tested;
   escaping gVisor itself was not attempted. In-process agent tools must still be harmless ones; the LangGraph
   adapter's `commandTools` ask for a sandboxed command, which a person approves
   (ADR 0028).
3. One real provider integrated and reconciled against its billing, to learn how far
   the estimates are off.
4. Running the control plane as more than one process, or accepting it as a single
   point of failure with a restart policy.
5. A restore rehearsed at realistic size, including workers reconnecting (E7 covers a
   small database only).
6. Retention at realistic size. Events, audit records and the stream are now removed
   after 30 days by default (ADR 0019), tested with a few thousand rows. How long the
   deletes take, and how the tables bloat, on a large log is not measured. Checkpoints
   kept by an agent adapter are outside Warren and have no retention.

## Not built

A user interface, SDKs, a GitHub integration, artifact storage, notifications, model
routing and forecasting (governor stages D and E), integrations with external build and
issue systems.

Governor stages D and E are deliberately not started. They are optimizations, and their
rule is that each ships with a measurement of cost and of result quality on the same
workload. There is no real workload yet to measure.
