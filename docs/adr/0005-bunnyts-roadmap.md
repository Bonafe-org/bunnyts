# ADR 0005 — BunnyTS roadmap

- **Status**: Accepted
- **Date**: 2026-12-27
- **Supersedes**: [ADR 0001](0001-roadmap.md)

## Context

ADR 0001 is Hyper's roadmap, and its four milestones are done. BunnyTS became
an independent project and needs its own.

## Decision

Two stages, in order. The project owner approved the plan on 2026-12-27.

1. **Independent framework.** Own version line, recorded public API, support
   policy, tests on every supported platform, an upstream policy, and
   measurements we made ourselves.
2. **Integrated platform.** Reference integrations for Next.js and Tauri,
   codemods, project metadata as a stable JSON contract, and a trust model
   for registries other than ours.

Work inside each stage follows
[the toolchain roadmap](../roadmap-toolchain-integrations.md) and
[the assessment](../assessment-2026-12.md).

Rules that apply to both:

- BunnyTS depends on no other project of its owner, and none depends on it.
- Bun already has a linter, a formatter, and a type checker. BunnyTS adds
  rules and commands to them, never a second engine.
- An integration is announced when its gate runs in CI, not before.
- Mobile is designed but deferred until an Android toolchain is available.

## Consequences

- Integrations are built before the first release, so the first release has
  something to show. The cost is that nobody outside can try them until then.
- Publishing, tagging, and deploying stay decisions of the owner.

## Validation criteria

- Every milestone in the toolchain roadmap that is called done names a CI job.
