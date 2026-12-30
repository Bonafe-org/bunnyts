---
name: bunny-perf-language-choice
description: Decide, for one measured piece of BunnyTS code, whether TypeScript, Rust or Blood should implement it, by building the candidates and comparing them with equal answers, then apply the winner and record the decision. Use after a performance survey names a place, when asked whether something should be rewritten in Rust or Blood, or when a native backend is proposed for Warren compute.
---

# Choosing TypeScript, Rust or Blood for a Piece of Code

The language is chosen by a measurement on the code in question, never by reputation. Most places end in TypeScript, because most of the time here is waiting and Bun's built-ins are already native code. A place gets a second implementation only when a recorded comparison shows it pays.

## What each can be used for

|                    | TypeScript on Bun                             | Rust                                                              | Blood                                                                  |
| ------------------ | --------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Status             | The project's language                        | Stable toolchain, pinned in `rust-toolchain.toml` when first used | Pre-alpha (0.0.x), no compatibility promise, Windows experimental      |
| Where allowed      | Everywhere                                    | `apps/warren-compute` native backend; `tools/`; a desktop shell   | `apps/warren-compute` native backend only, optional and off by default |
| Never              |                                               | `packages/*`, `apps/warren/src`                                   | `packages/*`, `apps/warren/src`, anything security-critical            |
| Cost of calling it | None                                          | A process per request unless loaded in-process                    | A process per request                                                  |
| Parallel work      | Concurrent I/O in one thread; workers for CPU | Threads                                                           | Not verified here                                                      |

Why the limits:

- **`packages/*` stay TypeScript.** Components are copied as source into other people's projects (`AGENTS.md`). A compiled binary cannot be copied that way, would have to be built per platform, and would be code nobody downstream can read. The fast option inside a package is a Bun built-in (`Bun.CryptoHasher`, `Bun.gzipSync`, `Bun.password`, `Bun.Glob`, native `JSON`), which `bun run native-only` already enforces over userland substitutes.
- **`apps/warren/src` stays TypeScript.** The control plane runs heartbeats and lease expiry and must not depend on anything a machine may lack (`apps/warren/test/independence.test.ts`).
- **A native backend is always the second implementation.** The TypeScript backend stays, stays correct, and is what runs when the native program is missing. Both pass the same contract tests.
- **Blood's cryptography and TLS are unaudited**, and its ownership checker is not a security review. Nothing that guards a secret, a signature or a boundary is written in it.
- **In-process native code (`bun:ffi`, a `cdylib`) gives up process isolation**: a crash or a memory error takes the worker with it. It needs its own recorded comparison against the process form and a written reason the gain pays for that.

## Procedure

### 1. Start from a measured place

You need the stage table from [`bunny-perf-survey`](../bunny-perf-survey/SKILL.md). If the largest stage is not computation in TypeScript, the answer is already TypeScript: fix the waiting, the start-up or the algorithm, measure again, and record it. Go on only when computation in TypeScript still dominates after that.

### 2. Make the TypeScript version as good as it gets first

Concurrent I/O with a bound, one pass in place of two, a `Set` in place of a scan, a built-in in place of a loop. A native candidate is compared with this version, not with the one you found. Otherwise the comparison credits the language with what the rewrite did.

### 3. Build the candidates as kernels

A kernel is the smallest program that does the same work on the same input and prints the same facts: no protocol, no error handling beyond what changes the work. It is an upper bound on what that language can give. Keep the checks that cost time (resolving real paths, staying below the root), so the kernels do equal work.

- Rust: `rustc -C opt-level=3 -o kernel.exe kernel.rs`, standard library only unless the crate is the point. Try one thread and several.
- Blood: its toolchain is not on `PATH`. In Git Bash: `export PATH="$HOME/.blood/bin:/c/Program Files/LLVM/bin:$PATH"`, then `blood check`, `blood build`. If the toolchain is absent, say so and compare the other two. Never assume it is installed, and never report a Blood number you did not measure.

Kernels of a recorded comparison are kept in `docs/performance/kernels/<id>/`.

### 4. Compare, each called the way it would be called

```bash
bun .agents/skills/bunny-perf-language-choice/scripts/compare.ts spec.json --save docs/performance/records/PERF-NNNN.json
```

The spec names the variants, the baseline (the best TypeScript version) and a hypothesis written before the run:

```json
{
  "id": "PERF-0001",
  "title": "content.hash of 1000 files: TypeScript, Rust and Blood",
  "hypothesis": "What is expected and why, written before running.",
  "baseline": "typescript",
  "parity": { "pattern": "[0-9a-f]{64}" },
  "variants": [
    { "id": "typescript", "description": "In process", "module": "./variants.ts", "export": "run" },
    { "id": "rust", "description": "One process per call", "command": ["./kernel.exe", "arg"] },
    {
      "id": "blood",
      "description": "One process per call",
      "command": ["./kernel"],
      "stdin": "request.json"
    }
  ]
}
```

- A `module` variant is called inside the process, as TypeScript in a running server is. A `command` variant is started for every call, start-up included, as a native backend is. This is the comparison that matters; a kernel timed without its start-up answers a different question.
- The script first checks that every variant gives the baseline's answer and times nothing until they do. `parity.pattern` compares the facts when the shapes differ.
- It runs randomized blocks ([ADR 0003](../../../docs/adr/0003-experiment-method.md)) and prints, per variant, an interval for its difference from the baseline, then `keep: <variant>`.
- Run it at the size the code really sees, and at a small size too. A program per call loses below some size; find it.

A trial that needs preparing outside the clock (an empty output folder each time) cannot be written as a spec: write a `run.ts` in the kernel folder that calls `runExperiment` from `tools/lab/experiment.ts` itself, with the same equal-answers check before timing.

To compare TypeScript before and after a change, keep the old file in the kernel folder as `before-<name>.ts` and give both as `module` variants.

### 5. Read the verdict

A challenger replaces the baseline only when the **whole interval** is a gain of at least 20% (`minGain`). A smaller or uncertain gain does not pay for a second implementation, its build, its tests and its CI job. When two challengers qualify, the larger gain wins; when Rust and Blood are close, Rust wins on maturity.

The 20% is the price of a second implementation. A change inside the TypeScript that is already there needs only an interval that excludes zero and tests that pin the answer. When a change wins on one input and loses on another, record both, keep it only if the input it wins on is the usual one, and say so in the row.

A native winner must also keep, in its real form: the deadline, the output limits, path validation, an empty environment, and termination on cancel, as `apps/warren-compute/src/native/runner.ts` enforces them. If the kernel only won without them, measure again with them.

### 6. Apply

- **TypeScript wins**: make the change in place, with tests that pin the answer (order, counts, limits, refusals), and show those tests pass on the old code where they can.
- **Rust or Blood wins**: add it as a backend behind `ComputeBackend`, capability by capability, with the contract tests of `apps/warren-compute/test/contract.test.ts` passing on both backends, a pinned toolchain, and a CI job that fails when its tests are skipped. The registry prefers it only for the capabilities the record covers.
- Either way follow `AGENTS.md`: docs, `CHANGELOG.md`, `bun run check`, `bun test`, `bun audit`.

### 7. Record

Add a row to [`docs/performance.md`](../../../docs/performance.md): the place, the date, the variants compared with their medians, what was kept, the record, and the condition that would re-open it. A decision to keep TypeScript is a row too: it stops the same question being measured again. A place timed and left alone gets a row with "Not compared", its stage medians, and no record.

Do not commit `apps/website/lib/package-perf.json` from a pass. `bun run bench:packages` rewrites it with the numbers of whatever machine ran it, and published numbers come from one named machine (ADR 0003). Restore it and say in the report that it needs re-running there.

## Never

- Report a number that was not measured here, or a Blood or Rust capability that was not built and run.
- Pool numbers from different machines, or compare a record with one from another machine.
- Trade a check for speed.
- Send source, binaries or measurements to an outside service.
