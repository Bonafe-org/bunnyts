# ADR 0021 — Execution credentials may read the repository index, when the operator allows it

- **Status**: Accepted
- **Date**: 2026-12-29

## Problem

The repository index (ADR 0020) exists so that agents can ask where a symbol is or what a
change reaches without reading files with model tokens. The code that runs an agent holds
an execution credential (ADR 0015), which can only `POST` usage, reservations and
admissions. It cannot read anything, so an agent has no way to ask the index.

## Alternatives

1. Give the agent's code the worker's own token. It reads the index, and also creates
   tasks, reads every project the worker belongs to, and never expires with the lease.
   This is what the execution credential was made to avoid.
2. Have the worker copy index answers into the task before the agent starts. The agent
   could not ask a follow-up question, which is most of the value.
3. Let agents create compute tasks that query the index. Tasks created by agents are
   proposals that wait for a human (ADR 0017), so every question would need approval.
4. Let the execution credential `GET` the repository routes of its own project.
5. The same as 4, only when the operator turns it on.

## Decision

Option 5.

With `WARREN_EXECUTION_REPOSITORY_READ=true`, an execution credential may send `GET` to
`/v1/projects/<its project>/repositories` and the routes below it. Everything else is
unchanged: other projects, every other route, and every method that writes are refused
as before, and the credential still stops working when the lease ends.

The switch is off by default. With it off, nothing about execution credentials changes.

The check is one function, `executionAllows` in `src/auth.ts`, called before any route
runs. The route then applies the usual membership check, so the worker that holds the
lease must be a member of the project.

Tools for agents are in the LangGraph adapter (`apps/warren-langgraph/src/tools.ts`), not
in Warren: `search_symbols`, `file_outline`, `file_dependencies`, `file_dependents`,
`change_impact`, `list_files`. They find the credential of the running task through an
`AsyncLocalStorage` set by the adapter, so the credential is never in the graph's state
and is not written to checkpoints.

Indexing stays out of an agent's reach. It is a task of kind `repository.index`, run by
the compute worker with the worker's own token, and a task an agent creates still waits
for a human.

## Trade-offs

- **What an execution can now see.** File paths, sizes, hashes, symbol names with their
  lines, and import relationships of every repository in the task's project. No file
  contents: the index does not hold any. For a project whose file and symbol names are
  themselves sensitive, leave the switch off.
- **All or nothing per Warren.** The switch covers every project. A per-project or
  per-task setting would be finer and was left out until someone needs it.
- **Read volume.** An agent can issue many reads. They count against the address rate
  limit (ADR 0015) like any request; there is no separate limit per execution.
- **Text from a repository reaches the model.** Symbol names and paths are chosen by
  whoever wrote the code. A name crafted to read like an instruction is a prompt
  injection route. The tools return names as data in a fixed line format and nothing
  else; they cannot stop a model from being misled by a name.

## Security

- Default closed. A test asserts every repository route is refused to an execution
  credential without the switch, and that with it only `GET` in the lease's own project
  is added.
- The index routes that write are `POST` and stay refused, so an execution cannot alter
  what other agents read.
- The tools refuse a Warren URL that is not TLS unless the host is loopback, and do not
  follow redirects, as the adapter does.

## Migration

None. One environment variable, off by default.
