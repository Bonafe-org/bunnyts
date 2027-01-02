# Akasha

Understand. Experiment. Evolve.

Akasha reads code, finds functions that may be written better, generates other ways to write
them, tries to show that each one is wrong, measures the ones that survive, and proposes a
change with the evidence for it.

> Do not assume an implementation is optimal. Generate alternatives, validate their
> correctness, measure their behavior, and select improvements based on reproducible evidence.

**State**: early. The engine, the command line and the adapters below work and are tested. It is
not published, and it runs from this repository. It needs no Warren, no Blood and no language model.

## Run it

Requires Bun 1.5+.

```bash
bun install
cd apps/akasha
bun bin/akasha.ts analyze src --root /path/to/project      # reads, runs nothing
bun bin/akasha.ts optimize src/users.ts --root /path/to/project
```

`optimize` ends in a proposal, or in the reason there is none. It never changes the source:

```bash
bun bin/akasha.ts approve <proposal-id> --root /path/to/project
bun bin/akasha.ts apply <proposal-id> --test "bun test" --root /path/to/project
bun bin/akasha.ts rollback <proposal-id> --root /path/to/project
```

`akasha --help` lists every command and option. Every command takes `--json`.

## What it does

| Step       | How                                                                                                                                                     |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Understand | The TypeScript compiler's own parser and types: functions, calls, syntax trees, and places seven rules can rewrite                                      |
| Generate   | Every rule form on its own and combined: all of them when they are few, a seeded random or evolutionary search when they are not                        |
| Validate   | Inputs made from the parameter types. Results, errors, changed arguments, shared objects, `-0`, key order and types must match. Failures are made small |
| Measure    | Randomized blocks, the original measured against itself, bootstrap intervals, memory                                                                    |
| Decide     | The time and memory front. A gain counts only when its whole interval is beyond the noise                                                               |
| Keep       | SQLite in `.akasha/`, by content, so nothing is stored twice                                                                                            |
| Change     | A diff that a person approves, applied in one step, only over the exact text that was analyzed                                                          |

## What a result means

- **"No difference found" is not a proof.** It says how many inputs were tried, from which seed, and
  what they were limited to. Akasha has no word for "equivalent".
- **A measurement is about one machine, one Bun version and one input size.** They are stored with it.
- **Experiments run your code with your rights.** They run in child processes with an almost empty
  environment and a time limit. That contains a crash, not an attack. `analyze` and `inspect` run nothing.

## Other languages

An experiment file (`*.akasha.ts`) can add implementations in other languages, and inputs for types
Akasha cannot make up itself. See [examples/polyglot](examples/polyglot).

| Backend   | Languages           | State                                                                                          |
| --------- | ------------------- | ---------------------------------------------------------------------------------------------- |
| `process` | any; Blood, Rust    | Implemented. One JSON request a line on stdin, one JSON answer a line on stdout                |
| `ffi`     | Blood, C, C++, Rust | Implemented, for numbers and arrays of numbers. C++ shares C's path and has no test of its own |
| `wasm`    | Blood, C, C++       | Implemented, for the same types. Needs `wasm-ld` for C. Rust is refused                        |
| Node-API  |                     | Planned                                                                                        |
| WASI      |                     | Planned                                                                                        |

`akasha runtimes` says what this machine has. A change of language is reported and never applied: it
changes how a project is built and shipped.

## Use it from a program

```ts
import { Akasha } from "bunny-akasha"

using akasha = new Akasha("/path/to/project")
const { files } = await akasha.analyze("src")
const experiment = await akasha.experiment({ file: "src/users.ts", functionName: "adultNames" })
if (experiment.recommendation.kind === "adopt") console.log(akasha.propose(experiment.id).diff)
```

## Limits

- It reads TypeScript and JavaScript. Other languages can only be candidates.
- It works on one function at a time, at the top level of a file. Methods and generators are listed
  and not experimented with.
- The rules cover arrays, strings and constants. They skip a callback that calls anything they do not
  know, so most code has no opportunities.
- Memory is an estimate, and cannot be seen for native code.
- Async functions work; what they do outside of their result is not compared.

## Tests

```bash
bun test                                 # native tests skip what is not installed
AKASHA_REQUIRE_TOOLCHAINS=1 bun test     # and fail here instead
```

Why it is built this way: [assessment](docs/assessment.md), [ADR 0001](docs/adr/0001-evidence-not-proof.md),
[ADR 0002](docs/adr/0002-language-boundaries.md).
