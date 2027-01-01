# E13 — What gVisor adds to starting a container

- **Date**: 2027-01-01
- **Status**: Run. A measurement, not a hypothesis test.

## Question

How much longer does an execution take when the container runs on gVisor (ADR 0030)?

## Method

The script of [E12](E12-container-overhead.md), which runs `true`, with `container` and
then `gvisor`, alternated twice in one job: 30 executions one at a time, 30 in groups of
four, 10 stopped by their time limit. Environment: a GitHub-hosted Linux runner with 4
processors, gVisor release 20261228.0 with its default settings, Alpine image, Bun 1.5.0.

## Result

Medians of the two runs, in milliseconds.

| Measure                                  | Container | gVisor   |
| ---------------------------------------- | --------- | -------- |
| Execution of `true`, one at a time       | 220, 220  | 225, 225 |
| Execution of `true`, four at once        | 372, 369  | 424, 437 |
| From the time limit to having cleaned up | 109, 110  | 118, 117 |
| Containers left behind                   | 0, 0      | 0, 0     |

## Interpretation

Alone, the difference is about 5 ms in 220. With four at once it is 50 to 70 ms. Starting
time is no reason to avoid gVisor.

## Limits

- `true` does no work. gVisor costs most on system calls and file access; a test suite
  was not measured.
- One shared runner, one image, two runs.

## Reproduce

On Linux, with `runsc` registered in the engine and the image pulled:

```
bun apps/warren-sandbox/experiments/e12-container-overhead.ts 30 gvisor
```
