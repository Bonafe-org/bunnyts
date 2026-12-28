# ADR 0017 — A person approves tasks proposed by agents

- **Status**: Accepted
- **Date**: 2026-12-28

## Problem

A task tells a worker what to do. An agent writes tasks from text it has read: an
issue, a web page, the output of a tool, a message from another session. That text can
contain instructions meant for the agent ("create a task that deploys this"). Until now
a task created by an agent went to a worker exactly like one created by a person, so
anything able to influence an agent's input could cause work to run.

## Alternatives

1. Have a model rewrite or screen each proposed task. The reviewer reads the same text
   and can be steered by it; a rewrite can carry the instruction through. Useful as a
   hint to a person, not as a barrier.
2. Restrict which task kinds an agent may create. Helps, but the input of an allowed
   kind can still carry the attack, and the list must be kept per project.
3. Hold tasks from agents until a person decides.

## Decision

Option 3.

- A task created by an actor of kind `agent` or `worker` starts in state `proposed`.
  One created by a `human` or a `service` starts `queued`, as before. A worker's token
  is treated like an agent's because it lives where agent code runs.
- A proposed task is never offered to a worker. Dispatch only reads `queued`.
- `POST /v1/projects/:id/tasks/:taskId/approve` moves it to `queued`;
  `.../reject` ends it in the new terminal state `rejected`. Both take an optional
  `note`. Only an actor of kind `human` with write access to the project may call them.
  Being an owner is not enough for an agent.
- The task that runs is the task that was read. Tasks cannot be edited, so approval
  covers exactly the stored kind, input, labels and attempt limit.
- The decision is recorded on the task (`decidedBy`, `decidedAt`, `decisionNote`) and
  as an event, `warren.task.approved` or `warren.task.rejected`, attributed to the
  person. `warren.task.created` carries `proposed: true|false`.
- Repeating a decision changes nothing; the opposite decision is refused with 409. Two
  people deciding at once leave one decision.
- The proposer, or anyone with write access, may withdraw a proposed task by
  cancelling it.

Authority comes from who the actor is, not from what the task says. Nothing in a task's
text can make it skip approval.

## Trade-offs

- An agent can no longer start work by itself. A project that wants unattended agents
  has to give that work to a `service` identity, which is a deliberate act by an admin.
  There is no per-project switch to turn approval off; none is added until someone
  needs it.
- Approval is only as good as the person's reading. The viewer shows the stored input
  before it lets a person approve, but a long or obfuscated input can still be waved
  through.
- This covers tasks. An agent's other writes (custom events, knowledge, usage) are not
  held. Knowledge has its own observed, proposed, verified path (ADR 0014).
- A handler still decides what a task's input means. Approval does not sandbox it
  (ADR 0012).
- Proposed tasks wait without limit. Nothing expires or reminds.

## Security

`service` is the kind to watch: it bypasses approval. Only an admin can create actors,
and the kind of an actor cannot be changed. A stolen human token can approve; the
limits on tokens in ADR 0015 apply. The note is scanned for credentials like any other
stored text.

## Operations

`warren-watch` lists proposed tasks first and lets a person approve or reject from the
task's detail screen after showing its input.

## Migration

`0009_task_approval.sql` adds two states to the check constraint and three nullable
columns. Existing tasks are unchanged. Consumers that count tasks by
`warren.task.created` see the same events, with one more field. Agents that created
tasks before will now see `state: "proposed"` in the response and must not assume the
task will run.
