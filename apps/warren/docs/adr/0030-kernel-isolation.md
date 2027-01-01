# ADR 0030 — Hostile code runs on a kernel of its own, with gVisor

- **Status**: Accepted
- **Date**: 2027-01-01
- **Implements**: the item deferred by ADR 0012 and ADR 0025.

## Problem

A container shares the host's kernel. One kernel bug reachable from inside is a way out,
so ADR 0025 limited the sandbox to code the operator would run anyway. Agents can now
ask for commands (ADR 0028), and what they ask for can be steered by text they read. A
person approves each command, but a person approving `bun test` does not read what the
tests do.

## Alternatives

1. A stricter seccomp profile. Fewer system calls reach the host's kernel, but those
   that do still run in it.
2. gVisor: a kernel written in Go that runs in user space and answers the command's
   system calls itself. Used through the same engine, as another runtime.
3. Kata Containers or Firecracker: a virtual machine per execution. A hardware
   boundary. Needs `/dev/kvm`, which many virtual servers do not offer, and a guest
   kernel to keep patched.
4. A hosted sandbox service. Sends the code to a third party and adds a paid dependency.

## Decision

Option 2, chosen per profile by the operator: `"isolation": "gvisor"`. The default stays
`"container"`, which is what existing policies mean.

- **No fallback.** The runtime is named on every start (`runsc` or `runc`), so the
  engine's own default never decides. The worker refuses to start when the engine lacks
  a runtime its policy needs, and a start without it fails instead of running weaker.
- **A task cannot choose.** Isolation is not a field of the request. It is written in
  the task's progress event and in its result.
- **Every restriction of ADR 0025 stays on**, under the new kernel: no network, read-only
  root, no capabilities, non-root user, limits.
- **Process limit.** gVisor's own threads count against the engine's limit, and reaching
  it kills the sandbox. Under gVisor the command is held by a per-user limit instead,
  which its kernel enforces for that sandbox alone and the command cannot raise. The
  engine's limit is set above it, at 128 plus 16 for each process allowed.

A related fault was found and fixed: a container that was created and never started was
reported as a command that had exited. It is now an engine error, and the task is tried
again.

Option 3 would be another value of the same field. It is not built: nothing here needs a
hardware boundary yet.

## Trade-offs

- **Linux only.** gVisor needs a Linux engine with `runsc` installed. Docker Desktop does
  not include it, so there a policy that asks for it stops the worker at start.
- **Compatibility.** gVisor implements most of Linux, not all. A program that needs a
  missing system call fails inside it.
- **Speed.** Starting costs about the same as a plain container (E13). Programs that make
  many system calls or open many files run slower; that was not measured.
- **Memory.** gVisor's own memory counts against the profile's limit. With 16 MB nothing
  starts; 32 MB ran a shell.
- **One more thing to update.** An old gVisor is an old kernel. The operator updates it.

## Security

Tested on a Linux engine, with a plain container as the control: the command sees
gVisor's kernel and not the host's version; the host's loaded modules, boot line,
`/proc/kallsyms` and `/proc/kcore`, which a plain container shows, are absent. All the
restriction tests of ADR 0025 run a second time under gVisor.

What this does not claim:

- **Not proof against every escape.** An attacker now needs a fault in gVisor and then
  one in the host's kernel through the few calls gVisor makes. No attack on gVisor
  itself was attempted here.
- Side channels through shared hardware are not addressed.
- The workspace is readable by the code. Show hostile code nothing secret; it has no
  network, but its output goes back to whoever asked.
- The image is still the operator's choice.

Keep the worker on a machine that holds nothing else of value.

## Operation

See `apps/warren-sandbox/README.md`.

## Migration

None. A policy without `isolation` behaves as before.
