# ADR 0012 — Agent execution and isolation

- **Status**: Accepted. Sections marked _planned_ are not implemented.
- **Date**: 2026-12-27

## Problem

An agent turns model output into actions. Model output can be steered by whatever the
agent reads, so its tools are an attack surface, and a run can also simply loop and
spend. Warren needs rules for what an agent execution may do before agents get tools
that matter.

## Alternatives

1. Run agents and their tools inside the worker process, trusted.
2. Run each execution in a container.
3. Run each execution in a microVM or a remote sandbox service.

## Decision

Constraints that hold now:

- **Every execution has limits**: tokens, estimated cost, model calls, steps and wall
  time. The adapter sets ceilings; a task can lower them, never raise them.
- **Budget is reserved before the first model call**, and spending that cannot be
  reported stops the run.
- **Cancellation reaches the model call**: the task's abort signal is passed to the
  runtime.
- **In-process tools are limited to harmless ones.** A tool that executes commands,
  writes to the file system, or opens network connections chosen by the model is not
  allowed in an in-process adapter.
- **Authorization stays in Warren.** An adapter does not decide who may run a task.

Planned, in this order:

1. _Planned_: a credential issued per execution, limited to that task's project and to
   reporting usage, progress and results, expiring with the lease. Today the adapter
   uses the worker's own token, which can do anything a project member can.
2. _Planned_: a tool permission list per task kind, enforced by the adapter and
   recorded in the task's events.
3. _Planned_: option 2 (a container per execution, no network by default, read-only
   root, resource limits, killed on cancellation) for tools that run code. A container
   is not a security boundary against a determined attacker; option 3 is the answer for
   untrusted code and is deferred until there is such a use case.

## Trade-offs

- Until item 1 exists, a compromised adapter process holds a member-level token.
- Until item 3 exists, useful agents (ones that edit code or run tests) cannot be run
  safely, and are not run.

## Security

Treat everything an agent reads as untrusted input. Never put secrets in prompts,
checkpoints or traces. Checkpoints hold conversation content and need the same
protection as the data the agent can read.

## Operation

Run adapters on machines that hold no credentials beyond their Warren token and their
model provider key.

## Migration

The limits and reservation flow do not change when isolation is added; the tool
execution moves out of the worker process.
