# E12 — What a container per execution costs

- **Date**: 2026-12-30
- **Status**: Run. A measurement, not a hypothesis test.

## Question

How much time does starting, inspecting and removing a locked-down container add to a
command that itself takes no time?

## Method

Script: `apps/warren-sandbox/experiments/e12-container-overhead.ts`, calling the same
`run` function the worker uses, with the command `true`.

- 30 executions one at a time, then 30 in groups of four.
- 10 executions of `sleep 60` with a one-second limit: time from the limit to the
  function returning.
- For scale, 30 calls of `docker version`: one round trip to the engine.
- Run twice. Environment: one Windows 11 laptop under other load, Docker Desktop
  29.8.2 (Linux engine in a virtual machine), Alpine image, Bun 1.5.0.

## Result

| Measure                                  | Median (two runs) | p95 (two runs) |
| ---------------------------------------- | ----------------- | -------------- |
| One round trip to the engine             | 171, 191 ms       | 207, 294 ms    |
| Execution of `true`, one at a time       | 1006, 1008 ms     | 2302, 2117 ms  |
| Execution of `true`, four at once        | 1369, 1339 ms     | 3735, 2319 ms  |
| From the time limit to having cleaned up | 855, 685 ms       | 995, 764 ms    |
| Containers left behind                   | 0, 0              |                |

## Interpretation

An execution costs about one second here. It makes five calls to the engine (remove,
run, inspect, remove, and a kill when stopped), each a process start plus a round trip
of roughly 0.2 s on this machine. That is acceptable for a test run and too much for
many small commands; a client that keeps one connection to the engine would remove most
of it, and is not built because nothing needs it yet.

## Limits

- Docker Desktop on Windows, where every call crosses into a virtual machine. A Linux
  host with a native engine is expected to be faster; not measured.
- One small image. A large image or a workspace with many files was not tried.
- A busy machine: the p95 figures vary between the two runs.

## Reproduce

```
docker pull alpine@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e
bun apps/warren-sandbox/experiments/e12-container-overhead.ts 30
```
