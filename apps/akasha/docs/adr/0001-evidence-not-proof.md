# ADR 0001 — Evidence, not proof

- **Status**: Accepted
- **Date**: 2027-01-02

## Context

Akasha suggests replacing code that works. A faster function that is wrong for one input is worse
than no suggestion. Proving two TypeScript functions equal is out of reach: even `a.map(f)` depends
on getters, holes, prototypes and the order of effects.

## Decision

- **Correctness comes before speed.** A candidate is measured only when its type checks and no input
  told it apart from the original.
- **The verdicts are `no-counterexample`, `refuted` and `inconclusive`.** No text, type or message says
  equivalent, safe or proven.
- **Comparing is strict.** `NaN`, `-0`, holes, key order, classes, thrown errors, changed arguments and
  results that are the caller's own objects all count. Only the wording of engine errors does not,
  since it quotes the code.
- **Rules are not trusted.** A rule states its conditions and its output is checked like any other.
- **A gain is an interval.** Variants run in randomized blocks. The original runs twice; that
  difference is the noise. A recommendation needs the whole interval beyond it, and at least 5%.
- **There is no score.** Time and memory stay separate, as a Pareto front.
- **A person approves.** `optimize` writes a proposal. Applying needs an approved one and the exact
  text that was analyzed.

## Consequences

- Real improvements are missed on a busy machine, and the answer is "no decision".
- Functions that use time, randomness or the network cannot be tested, and are refused.
- Measuring runs repeat in their candidates and verdicts, not in their times. With `--no-bench` the
  record is the same to the byte.
