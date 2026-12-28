# E4 — Agent runtimes on Bun

- **Date**: 2026-12-27
- **Status**: Run for LangGraph.js. The other two finalists got a smoke test only.

## Question

Which agent runtime should get Warren's first adapter? The adapter runs inside a Bun
worker, so the runtime must run on Bun, stop on an abort signal, and let a different
process continue a run after the first one dies.

## Candidates

Nine were assessed from their official documentation and package registries on
2026-12-27; ADR 0011 lists them with the reasons. Three were installed, in a directory
outside the repository:

| Package                                                             | Version      |
| ------------------------------------------------------------------- | ------------ |
| `@langchain/langgraph` + `@langchain/langgraph-checkpoint-postgres` | 1.8.2, 1.2.0 |
| `@openai/agents`                                                    | 0.25.0       |
| `@mastra/core`                                                      | 1.91.0       |

## Method

No model was called and no API key was used. Scripts are in `experiments/e4/`.

**LangGraph.js** (`lg.ts`): a graph of five steps in sequence. Each step writes one row
to a table (standing in for a tool's side effect), then waits 200 ms. State is saved
with the official PostgreSQL checkpointer. Each scenario is a separate OS process:

1. Clean run.
2. The process exits (code 137) inside step 3, after the side effect. A new process
   continues the same thread.
3. An `AbortSignal` fires 300 ms into the run.
4. Step 3 asks for approval (`interrupt`); the process ends; another process answers.
5. Two processes run the same thread at once.
6. A finished thread is invoked again with new input.

**The other two**: import time and memory; for `@openai/agents`, one tool-calling loop
against an in-process fake model, and a pre-aborted signal.

Environment: one Windows 11 laptop, Bun 1.5.0, PostgreSQL 17.12 in Docker. Scenarios
were run once each; import measurements three times.

## Result

### LangGraph.js

| Scenario                                    | Observed                                                                                                             |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Runs on Bun, Postgres checkpointer included | Yes                                                                                                                  |
| Clean run                                   | 5 steps, 5 effects                                                                                                   |
| Killed in step 3, resumed by a new process  | Continued at step 3 and finished. Step 3's effect happened **twice**                                                 |
| Abort                                       | `AbortError` 2 ms after the signal. No later step ran. The checkpoint held step 1 only; step 2's effect had happened |
| Interrupt, resumed by a new process         | Stopped before step 3, finished after the answer, each effect once                                                   |
| Two processes, same thread                  | **Both ran all five steps**: every effect twice. Nothing stopped the second                                          |
| Finished thread invoked again               | Ran all steps again and appended to the old state                                                                    |

### Cold start (3 runs each; a bare Bun process uses 25 MB)

| Import                   | Time         | Memory (RSS) | Installed size |
| ------------------------ | ------------ | ------------ | -------------- |
| `@langchain/langgraph`   | 115 – 131 ms | 53 – 54 MB   | 27 MB          |
| `@openai/agents`         | 183 – 402 ms | 77 – 96 MB   | 31 MB          |
| `@mastra/core/workflows` | 309 – 490 ms | 112 – 156 MB | 55 MB          |

`@openai/agents` on Bun: the tool loop completed (2 model calls, usage summed as 20
input and 10 output tokens), the run state serialised to a string, and an aborted signal
raised `AbortError`.

## Interpretation

LangGraph.js does what the adapter needs on Bun. Three behaviours shape the adapter:

- **A step interrupted by a crash or an abort runs again.** Checkpoints are taken
  between steps, so anything a step did before dying is repeated. Tools with side
  effects need idempotency keys. This is at-least-once, the same guarantee Warren gives.
- **The runtime does not prevent two runners on one thread.** Warren's lease has to:
  one live lease per task, and the thread id derived from the task.
- **Invoking a finished thread starts over.** The adapter must read the thread's state
  first and decide between starting, continuing and doing nothing.

## Not covered

- A real model, real token usage and streaming.
- Crash recovery for `@openai/agents` and Mastra. Their documentation describes saved
  state for approvals (OpenAI Agents) and for suspended workflows, with durable agents
  in beta (Mastra); neither was tested here.
- Mastra beyond importing it.
- Long runs, large state, checkpoint growth, concurrent threads.
- A crash between a step finishing and its checkpoint being written.

## Reproduce

Copy `experiments/e4/` somewhere outside the repository, then:

```sh
bun install
export E4_DATABASE_URL=<a scratch PostgreSQL database>
bun lg.ts setup
bun lg.ts cold
bun lg.ts run t1 s3; bun lg.ts resume t1
bun lg.ts abort t2
bun lg.ts interrupt t3; bun lg.ts resume t3 yes
bun lg.ts run t4 & bun lg.ts run t4 & wait
bun cold.ts @openai/agents; bun oa.ts
```
