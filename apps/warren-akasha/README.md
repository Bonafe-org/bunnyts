# Bunny Warren Akasha worker

Runs [Akasha](../akasha) analyses and experiments as Warren tasks, and writes a change only after a
person approved it in Warren. It is a worker like any other: neither Warren nor Akasha depends on it.

**State**: implemented and tested against a real Warren and PostgreSQL.

## Tasks

| Kind                      | Input                                                                                                                                     | Result                                                    |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `akasha.analyze`          | `root`, `path?`                                                                                                                           | Functions counted, places a rule could rewrite            |
| `akasha.experiment`       | `root`, `file`, `functionName?`, `seed?`, `strategy?`, `maxCandidates?`, `timeBudgetMs?`, `cases?`, `blocks?`, `inputSize?`, `benchmark?` | Candidates with verdicts and measurements, and the advice |
| `akasha.report`           | `root`, `experimentId`                                                                                                                    | The same for a stored experiment                          |
| `akasha.refactor.propose` | `root`, `experimentId`, `candidateId?`                                                                                                    | The diff, and the id of the task that would apply it      |
| `akasha.refactor.apply`   | Made by `propose`                                                                                                                         | Whether the file changed                                  |

`root` is a name from the policy, never a path. Ask for it with the label `akasha:<root>`.

## Run it

1. Write a policy ([policy.example.json](policy.example.json)). A project without `apply` is never
   written to. `test` is a program with its arguments, run in the project after a change; if it fails,
   the file is put back.
2. To let people approve changes, start Warren with
   `WARREN_EXECUTION_PROPOSE_KINDS=akasha.refactor.apply`.
3. Create a `worker` actor in Warren and make it a member of the projects it serves.
4. Start it:

```
WARREN_WORKER_URL=wss://warren.example/v1/worker/connect \
WARREN_WORKER_TOKEN=... \
WARREN_AKASHA_POLICY=/etc/warren/akasha.json \
bun start
```

It runs one task at a time. Two experiments at once would measure each other.

## How a change is approved

`propose` asks Warren for an `akasha.refactor.apply` task that holds the diff. Warren keeps it as
`proposed` until a person decides. When it runs, the worker checks that:

- the operator allows changes in this project;
- the diff in the task is the one Akasha would apply, by hash;
- Warren says a person decided on this very task. One created directly, by anyone, is refused;
- the file still has the text that was analyzed (Akasha's own check).

## What it does not do

- **It is not a sandbox.** An experiment runs the project's code with this worker's rights. Give it
  only projects whose tests you would run on that machine, and a user of its own.
- **It takes no code in a task.** Inputs with unknown fields are refused, so a candidate written by an
  agent has to reach the project another way first. Running one safely would take a sandboxed
  Akasha, which does not exist.
- **Evidence stays in the project**, in `.akasha/`. Warren gets a summary, because it has no place for
  artifacts.
