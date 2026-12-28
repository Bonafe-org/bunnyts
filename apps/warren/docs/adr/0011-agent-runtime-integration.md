# ADR 0011 — Agent runtime integration strategy

- **Status**: Accepted
- **Date**: 2026-12-27

## Problem

Agents need a runtime for the model loop, tool calls and internal state. Warren must use
one without becoming dependent on it, and must pick the first one to integrate.

## Boundary

| Warren owns                                 | The runtime owns                    |
| ------------------------------------------- | ----------------------------------- |
| Identity, authorization, project membership | The agent loop and model calls      |
| Tasks, leases, cancellation requests        | Tool invocation                     |
| Events, audit, provenance                   | Its internal state and checkpoints  |
| Budgets and usage accounting                | Streaming of its intermediate steps |

No runtime replaces Warren's scheduler, worker registry, event backbone or authorization.

## Decision

1. **The core has no agent framework.** A test fails the build if `apps/warren` imports
   or depends on one.
2. **An adapter is a Warren worker.** It lives outside the core with its own
   dependencies, connects with the worker protocol, receives a task under a lease, runs
   the runtime, reports progress and usage through the public API, and honours
   cancellation. It makes no authorization decisions.
3. **The first adapter targets LangGraph.js.**
4. **No generic adapter interface yet.** It is extracted when a second adapter exists.

Rules the first adapter must follow, from experiment E4:

- The runtime thread id is derived from the task id, and the worker lease is what
  guarantees a single runner; LangGraph does not.
- Read the thread state before invoking: start, continue or do nothing.
- Tools with side effects carry an idempotency key, because an interrupted step repeats.
- Reserve budget before running and report usage per model call.

## Candidates

Assessed on 2026-12-27 from official documentation and package registries.

| Candidate         | Verdict            | Main reason                                                                                                                                           |
| ----------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| LangGraph.js      | **Chosen**         | In-process library, MIT, official PostgreSQL checkpointer, abort signal, interrupt and resume, no model lock-in. Ran on Bun in E4                     |
| OpenAI Agents SDK | Runner-up          | States Bun support; ran on Bun in E4. Saved run state is documented for approvals only and is stored by the application; no official PostgreSQL store |
| Mastra            | Later              | States Bun support, PostgreSQL storage. Crash recovery for agents is marked beta. Heaviest of the three to load                                       |
| LangChain.js      | Not a target       | Its agents get durability from LangGraph; use it inside an adapter only where it measurably helps                                                     |
| Deep Agents (JS)  | Later              | A harness built on LangGraph; can be added on top of the first adapter                                                                                |
| Claude Agent SDK  | Later              | Runs a bundled CLI as a child process, keeps sessions as local files with a best-effort mirror, Claude models only. A different adapter shape         |
| Vercel AI SDK     | Not a runtime here | No persistence of a run in the SDK; suitable as a model-call layer inside an adapter                                                                  |
| Langflow          | Not in the core    | A Python server. Usable as a separate experimentation tool through its API                                                                            |
| LangSmith         | Optional sink      | Not a runtime. Accepts OpenTelemetry traces; self-hosting is an enterprise add-on                                                                     |

## Trade-offs

- LangGraph.js publishes no statement of Bun support. E4 is one machine and simple
  graphs; an upgrade of either could break it. The adapter's tests must run on Bun.
- Its documentation notes features that exist only in the Python version.
- Open upstream issues report cases where stopping a streamed run does not stop the
  graph. E4 tested abort on `invoke` only.

## Security

Prompts, code and credentials do not go to an external tracing service unless a project
explicitly enables it. OpenTelemetry stays the default. An adapter gets a credential
scoped to its execution, not a project-wide one. Running an agent with file or network
access needs the execution isolation decision first.

## Operation

Checkpoints live in a PostgreSQL schema owned by the adapter, not in Warren's tables.

## Migration

Replacing the runtime means replacing one adapter. Tasks, events and usage records do
not change.
