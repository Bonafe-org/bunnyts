# Bunny Warren — LangGraph adapter

Runs [LangGraph.js](https://github.com/langchain-ai/langgraphjs) workflows as Bunny
Warren tasks. It is a Warren worker: Warren does not depend on it, and Warren's test
suite fails if an agent framework is imported into the core.

## Status

Implemented and tested against a real Warren control plane and PostgreSQL, with a
scripted model. **It has not been run against a real model provider.**

|                                                                           |                                                      |
| ------------------------------------------------------------------------- | ---------------------------------------------------- |
| One task = one LangGraph thread, continued from its checkpoint on a retry | Implemented                                          |
| Budget reserved before the first model call; returned when the run ends   | Implemented                                          |
| Every model call reported to the usage ledger before the next one starts  | Implemented                                          |
| Limits per attempt: tokens, estimated cost, model calls, steps, time      | Implemented                                          |
| Stops when Warren cancels the task or takes the lease away                | Implemented                                          |
| Human approval (`interrupt`)                                              | Not supported: the task fails                        |
| Streaming model output to Warren                                          | Not implemented; one progress update per graph step  |
| A credential scoped to one execution                                      | Implemented: the adapter uses the lease's credential |
| Commands in a container, each approved by a person                        | Implemented (`commandTools`)                         |
| Isolation of other tools                                                  | None. See below                                      |

## Use

```ts
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres"
import { Worker } from "bunny-warren/worker"
import { langGraphHandler } from "./src/adapter.ts"

const checkpointer = PostgresSaver.fromConnString(process.env.CHECKPOINT_DATABASE_URL!, {
  schema: "langgraph",
})
await checkpointer.setup()

const graph = buildYourGraph().compile({ checkpointer })

const worker = new Worker({
  url: "wss://warren.example/v1/worker/connect",
  token: process.env.WARREN_WORKER_TOKEN!,
  handlers: {
    agent: langGraphHandler({
      graph,
      warren: { baseUrl: "https://warren.example" },
      limits: { maxTokens: 200_000, maxModelCalls: 25, maxSteps: 50, timeoutMs: 600_000 },
    }),
  },
})
await worker.start()
```

A task for it:

```json
{
  "kind": "agent",
  "input": {
    "input": { "messages": [{ "role": "user", "content": "..." }] },
    "limits": { "maxTokens": 50000 }
  }
}
```

`input.input` is the graph's input. `input.limits` may lower the adapter's limits and
cannot raise them.

The worker actor must be an `owner` or `member` of the project, because it reserves
budget and reports usage there.

## What happens in a run

1. The saved state of the thread (thread id = task id) decides: no checkpoint, start;
   unfinished, continue; finished, return the saved result without calling a model.
2. A reservation is requested for the attempt's token limit (and cost limit, if set).
   If a budget refuses, the task fails at once and is not retried.
3. The graph runs. Before each model call the call limit is checked. After each one the
   usage is sent to Warren, and the run stops if the attempt's token or cost limit is
   passed, or if the report cannot be delivered.
4. The reservation is settled, whatever the outcome.

Failures that would only spend more on a retry (a limit reached, a refused budget) fail
the task permanently. Other errors use Warren's normal retry, and the next attempt
continues from the last checkpoint.

## Things to know

- **At-least-once steps.** A step interrupted by a crash, a cancellation or an error
  runs again on the next attempt, including whatever its tools did. Give tools with side
  effects an idempotency key. (Measured in Warren's experiment E4.)
- **Limits are per attempt.** For a ceiling across attempts, set a task budget in
  Warren; Warren cancels the task when recorded usage reaches it.
- **A limit is noticed after the call that crosses it.** The model call that passes the
  token limit is paid for and recorded; the next one does not happen.
- **Token mapping.** LangChain includes cached tokens in `input_tokens`. The adapter
  reports uncached input, cache reads and cache writes separately, and attaches the
  original numbers.
- **Models that report no usage** are not estimated. The result carries
  `modelCallsWithoutUsage`, and those calls are missing from budgets.
- **Provider and model names** come from LangChain's `ls_provider` and `ls_model_name`
  metadata. Register the same names in Warren's price catalog to get cost estimates.
- **Checkpoints** are stored by LangGraph in a schema you choose, not in Warren's
  tables. They contain the conversation, so treat that database accordingly.

## Asking about the code

`repositoryTools` gives an agent six tools over Warren's
[repository index](../warren/docs/repository.md): `search_symbols`, `file_outline`,
`file_dependencies`, `file_dependents`, `change_impact` and `list_files`. Answers are
short lines with `path:line` references, so the agent can decide what to read before
spending tokens on a file.

```ts nocheck
import { repositoryTools } from "bunny-warren-langgraph/tools"

const tools = repositoryTools({ warren: { baseUrl: WARREN_URL }, repository: "bunnyts" })
const model = chatModel.bindTools(tools)
// ...build the graph with a tool node over `tools`, then pass it to langGraphHandler.
```

- Warren must run with `WARREN_EXECUTION_REPOSITORY_READ=true` (ADR 0023). Without it
  each tool answers that the index is not open to the task.
- The tools act with the credential of the task that is running. Build them once; they
  find the right credential on each call, and it is never part of the graph's state.
  Outside a task run by `langGraphHandler` they answer that they have no task.
- The repository must have been indexed
  ([the indexer](../warren/docs/repository.md#the-indexer)). The tools do not search
  file contents unless `content` is given (see [Choosing context](#choosing-context));
  otherwise that is the `code.search` compute capability, which runs as a task.
- Names and paths come from the repository and reach the model as written. Treat a
  repository you do not trust as untrusted input.

## Running commands

`commandTools` lets an agent ask for a command. It runs nothing itself: `run_command`
proposes a `sandbox.exec` task, a person approves or rejects it, and the
[sandbox worker](../warren-sandbox/README.md) runs it in a container without network.
`command_result` waits again for one that was not finished in time.

```ts nocheck
import { commandTools } from "bunny-warren-langgraph/commands"

const tools = commandTools({
  warren: { baseUrl: WARREN_URL },
  profile: "bun-test",
  workspace: "/work/bunnyts",
  describe: "Bun 1.5 with the repository's dependencies installed.",
})
```

- Warren must run with `WARREN_EXECUTION_PROPOSE_KINDS=sandbox.exec` (ADR 0028), and a
  sandbox worker must offer the profile.
- The agent chooses the command and its input. The profile and the workspace are yours.
  Give agents a profile with `"isolation": "gvisor"` where the engine is Linux.
- Pass the tools to a `ToolNode`. It gives each call its id, which is how a step repeated
  after a crash finds the command it already asked for instead of asking twice.
- Waiting for a person counts against the run's `timeoutMs` and holds a worker slot.
  `waitMs` (default 10 minutes) is how long one call waits before it answers with an id.
- The workspace is read-only. To propose an edit, the agent copies it to `/tmp`, changes
  the copy and prints a diff.
- Output is untrusted text that reaches the model, cut to `maxOutputChars` per stream.

## Choosing context

`selectContext` picks the files that matter for a question and describes them as
outlines, inside a token budget, without calling a model (ADR 0024).

```ts nocheck
import { selectContext } from "bunny-warren-langgraph/context"
import { indexReader } from "bunny-warren-langgraph/index-reader"

const reader = indexReader({ warren: { baseUrl: WARREN_URL }, repository: "bunnyts", access })
const context = await selectContext(reader, {
  query: "How does submitBatch replace the symbols of a file?",
  changed: ["apps/warren/src/repository/store.ts"],
  budget: { maxInputTokens: 8000, reservedTokens: 6000 },
})
// context.text goes in the prompt; context.files says what was chosen and why.
```

The agent tool `find_relevant_files` does the same from inside a task.

Words that are in no declared name and no path find nothing unless you pass `content`,
a function that searches file contents. Warren holds none, so it runs where the files
are. `contentSearch` in `apps/warren-compute/src/content-search.ts` is one, over the
`code.search` capability; `repositoryTools` takes the same option.

```ts nocheck
const content = contentSearch({ registry, root: "/work/bunnyts" })
await selectContext(reader, { query, budget, content })
```

It only helps a worker that has the indexed files at `root`, it reads every file for
each word it looks up (at most five), and an error from it ends the selection.

What to expect, from [E10](../warren/docs/experiments/E10-context-selection.md): a
question that names a function or class finds its file (10 of 10); a question in plain
words often does not (7 of 10, or 8 of 10 with `content`), unless its words are in the
file's path. The result says where to read, not what is there, and
costs about as much as reading the one right file. Token counts are estimates.

## Pacing

With `pacing: { priority: "normal" }` the adapter asks Warren's admission endpoint before
every model call, waits when told to, and reports how the call ended, including a
provider's rate-limit response and its `Retry-After`. It only has an effect for
providers whose limits are entered in Warren.

Set `maxRetries: 0` on the model objects. Otherwise the model client retries a rate
limit by itself while Warren is also holding callers back.

The size the adapter states before a call is a guess (about four characters per token)
used for pacing only; the provider's real numbers replace it afterwards.

## Isolation

Tools run inside the worker process with the worker's privileges. Do not give a graph
tools that run commands, write files or reach arbitrary network addresses on behalf of
model output. For commands use [`commandTools`](#running-commands), which run in a container.

## Test

```sh
# from apps/warren: docker compose up -d
bun --env-file=../warren/.env test
```

Without `WARREN_TEST_DATABASE_URL` the tests are skipped.
