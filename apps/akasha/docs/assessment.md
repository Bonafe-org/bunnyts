# Technical assessment

What was found in the BunnyTS repository before Akasha was written (January 2027), and what followed
from it.

## Architecture as found

`packages/*` are components copied into other people's projects. They contain no Rust or Blood, and
an insecure default in one ships to all of them. Products live in `apps/`: `apps/warren` is a control
plane with PostgreSQL and NATS, and `warren-compute`, `warren-sandbox` and `warren-panel` are programs
around it that it does not depend on.

## Decisions

| Found                                                                                                                       | Decided                                                                                    |
| --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| [ADR 0005](../../../docs/adr/0005-bunnyts-roadmap.md): products here do not depend on BunnyTS, and Warren has a test for it | Akasha is `apps/akasha`, imports neither BunnyTS nor Warren, and has the same kind of test |
| An earlier experiment (EXP-0005) scored the TypeScript API 16 of 16 on repository analysis                                  | One parser. Oxc is faster and gives no types, and half of the rules need them              |
| [ADR 0003](../../../docs/adr/0003-experiment-method.md): randomized blocks and bootstrap intervals                          | The same method. Tinybench runs one case to completion and then the next                   |
| `packages/cli/src/stats.ts` has the statistics                                                                              | A copy of four functions, with a test that both give the same numbers                      |
| No property-testing library                                                                                                 | A small seeded generator driven by TypeScript types, and a shrinker                        |
| `warren-compute` runs a Blood program over JSON lines                                                                       | The `process` adapter does the same, for any language                                      |
| The npm name `akasha` is taken                                                                                              | The package is `bunny-akasha`, private, with the command `akasha`                          |

## Reused

- The experiment method, the PRNG and the bootstrap of BunnyTS's own benchmarks.
- The way `warren-compute` runs a native program, finds Blood and bounds what it may answer.
- The repository's formatter, type checker, test runner and CI.

## Verified and not

Verified on Windows with Rust 1.100.1, Clang 23.1.7 and Blood 0.0.26: libraries from Rust, C and
Blood; WebAssembly from C and Blood; programs from Rust and Blood. CI has a job for Linux.

Not built: Node-API, WASI, Rust to WebAssembly, languages other than TypeScript and JavaScript as
sources, rewrites across functions or files, and a caller for language models. A model's idea enters
as a file (`--candidate`) and gets the same checks as any other.

## Risks

- **A wrong rule.** Rules are conservative, and the checks do not trust them: a rule's output is
  validated like a stranger's.
- **Inputs that miss the difference.** A verdict names its inputs, and never says more.
- **Noise read as a gain.** The original is measured against itself in every run. If the two differ
  by more than 5%, the run decides nothing.
- **Running project code.** Documented, and never done by `analyze`. Code nobody vouches for belongs
  in a sandbox that Akasha does not have.
