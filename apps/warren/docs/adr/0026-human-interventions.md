# ADR 0026 — A person's message is an event only a person can write

- **Status**: Accepted
- **Date**: 2026-12-30

## Problem

A person watching a project can approve, reject or cancel a task (ADR 0017) and nothing
else. There is no way to tell the people and agents of a project something while work
is going on ("stop after this file", "use the staging key", "I am taking this one"),
and no way to see later that a person stepped in, apart from reading who caused each
event.

A custom event would carry the text, but any member with write access can write a
custom event, agents included. A reader could not tell a person's instruction from text
an agent wrote after reading a web page.

## Alternatives

1. A convention on custom events (`human.message`). Nothing stops an agent from
   writing one.
2. A table of messages with read state, threads and delivery. A chat system inside the
   control plane, with its own retention and access rules, before anyone has used the
   simple form.
3. Push the message to the worker over its WebSocket. Reaches a running task at once,
   but needs a new frame in the worker protocol, and only reaches workers.
4. One reserved event type that only a person's token can produce.

## Decision

Option 4.

- `POST /v1/projects/:id/interventions` with
  `{ id?, kind: "message", to, text }`. `to` is `{ kind: "project" }`,
  `{ kind: "actor", actorId }` or `{ kind: "task", taskId }`.
- Only an actor of kind `human` with write access to the project may call it. The kind
  is checked before the body is read. An owner that is an agent is refused.
- It stores one event, `warren.intervention.message`, schema version 1, with payload
  `{ to, text }`, attributed to the person. A message to a task carries the task in
  `context.taskId`. Types under `warren.` cannot be written through the events route,
  so no other actor can produce this event.
- The recipient must be a member of the project, or a task of the project. Anything
  else is `404`.
- Text is 1 to 4000 characters, not blank, without control characters other than line
  break and tab, and goes through the same credential scan as every stored body.
- `id` makes a retried send safe: the same person sending the same id again stores
  nothing and gets the first message back. An id already used by another event, or by
  another person's message, is refused with `409`.
- "A person stepped in" is then a property clients can read from the log:
  `warren.intervention.*`, `warren.task.approved`, `warren.task.rejected`, and a
  cancellation caused by an actor of kind `human`. `warren-watch` marks these and can
  filter by them.

## Trade-offs

- A message is recorded, not delivered. Nothing tells the sender that anyone read it,
  and a running task learns of it only if its code reads the event log.
- Agent code that runs under an execution credential cannot read the project at all
  (ADR 0015), so it cannot read messages. Reaching a running execution needs either a
  read scope for executions or a frame in the worker protocol. Neither is part of this
  decision, and the LangGraph adapter is unchanged.
- A message to one member is still readable by every member of the project. `to` says
  who it is for, not who may see it.
- Messages share the event log's retention, 30 days by default (ADR 0019).
- There is no editing and no deleting. A correction is another message.
- Messages do not cross to another node. Federation (ADR 0020) covers budgets only.

## Security

- The sender comes from the token. A body that names a sender is rejected as having an
  unknown field.
- A message from a person is an instruction an agent may act on. That is the purpose,
  and why only a person's token can write one: text an agent has read cannot produce
  it. A stolen person's token can; the limits of ADR 0015 apply.
- Message text is data to every client that draws it. Control characters are refused on
  the way in, and `warren-watch` replaces them again on the way out.
- A web page that holds a person's token can send messages in that person's name
  (ADR 0028).

## Operations

Nothing to configure. `warren-watch` shows messages in the event list; the filter key
cycles to events caused by a person.

## Migration

None. No table changes. Consumers see a new event type.
