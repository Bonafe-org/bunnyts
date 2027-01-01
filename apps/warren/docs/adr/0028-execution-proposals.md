# ADR 0028 — A running task may propose other tasks, when the operator allows it

- **Status**: Accepted
- **Date**: 2026-12-31

## Problem

ADR 0025 gave Warren a worker that runs commands in containers. An agent running as a
task could not use it: the only credential its code holds (ADR 0015) cannot create or
read tasks. Agents that need a test run or a type check had no route but running the
command in their own process, which ADR 0012 forbids.

## Alternatives

1. Give the agent's code the worker's own token. It could create any task in every
   project the worker belongs to, and it outlives the lease.
2. A frame in the worker protocol that asks for a task. A second way to create tasks,
   with its own checks to keep equal to the first.
3. Let the execution credential create any task of its project. A compute or deploy task
   would then be one approval away from text an agent read.
4. Let it create only task kinds the operator names, always as proposals, and see only
   those.
5. The same as 4, without approval for profiles marked harmless.

## Decision

Option 4. `WARREN_EXECUTION_PROPOSE_KINDS` lists the kinds, for example `sandbox.exec`.
It is empty by default, and then nothing about execution credentials changes.

- `POST .../tasks` with an execution credential: the kind must be on the list. The task
  is stored as `proposed`, whatever kind of actor holds the lease, and a person decides
  (ADR 0017). It takes the correlation id of the task that asked, and
  `warren.task.created` carries that task's id as `parentTaskId`.
- `GET .../tasks/:id` and `.../cancel`: only for tasks of a listed kind with the same
  correlation id as the running task. Others answer `404`. An id already used by a task
  outside that set is `409` and returns nothing about it.
- Approving, rejecting, listing tasks and reading events stay refused.

The LangGraph adapter has the tools (`commandTools`). The task id is derived from the
running task, the tool call and the request, so a step that runs again after a crash
finds the command it already asked for: one approval, one run. If the agent's task is
cancelled, its pending command is cancelled too.

Option 5 was left out. Every command waits for a person until someone has a profile for
which that is measurably in the way.

## Files an agent wants to change

A sandboxed command cannot write to the workspace, and that stays. An agent that edits
code copies the workspace to `/tmp`, changes the copy and prints a diff; the diff is the
result, and applying it is left to a person or to a worker that is trusted to write.
This needs no new mechanism, and a test does it with a real container. The profile's
output limit bounds the size of the diff, and a cut diff says it was cut.

## Trade-offs

- **The agent holds its worker slot while it waits**, and the wait counts against its
  time limit. The tool stops waiting after a set time and gives the agent the id to ask
  again. Suspending the graph instead would need the adapter to support `interrupt`.
- **The correlation id is the boundary.** If the person who created the agent's task put
  other tasks of a listed kind under the same correlation id, the execution can read and
  cancel those too.
- **Approval is as good as the reading.** The person sees the exact command; one who
  approves without reading has a sandbox and nothing else.
- **No limit of its own on proposals.** They count against the address rate limit and the
  agent's step limit.

## Security

Tested: refused by default; a kind not listed; another person's task of a listed kind
cannot be read, cancelled or taken over by its id; an execution cannot approve its own
proposal; no event access. Removing any of these checks makes a test fail.

Command output is untrusted text that reaches the model.

## Migration

None. One environment variable, empty by default, and an optional field on one event.
