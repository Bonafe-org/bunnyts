# ADR 0012 — Agent execution and isolation

- **Status**: Accepted. The planned items are implemented by ADR 0015 and ADR 0025.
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

1. Implemented (ADR 0015): a credential issued per lease, limited to that task's project
   and to reporting usage, holding budget and pacing, and dead when the lease ends. The
   adapter uses it and no longer holds the worker's own token.
2. Implemented (ADR 0025): a permission list per profile, written by the operator,
   enforced by the sandbox worker and recorded in the task's events. In-process tools
   of an adapter stay limited to harmless ones, as above.
3. Implemented (ADR 0025): a container per execution, no network, read-only root,
   resource limits, killed on cancellation, for commands. A container is not a security
   boundary against a determined attacker; a microVM or a remote sandbox is the answer
   for untrusted code and is deferred until there is such a use case.

## Trade-offs

- A handler still runs inside the worker process, which holds the worker's own token.
  The execution credential limits code that is handed only the task context; it does
  not protect against code that can read the process's memory.
- An agent can have tests and linters run for it, through tasks a person approves. It
  still cannot edit code: the sandbox sees a repository read-only.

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
