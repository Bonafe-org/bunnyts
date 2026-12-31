# ADR 0025 — Commands run in a container per execution, under an operator's policy

- **Status**: Accepted
- **Date**: 2026-12-30
- **Implements**: the two planned items of ADR 0012.

(Numbers 0022 to 0024 are taken by changes under review.)

## Problem

ADR 0012 forbids tools that run commands inside an agent's process, and left two things
planned: a permission list for what an execution may do, and a container per execution
for tools that run code. Without them an agent cannot run a test suite or a linter.

## Alternatives

1. Start the command as a child process of the worker with a reduced environment. No
   boundary for the file system, the network or memory.
2. One long-lived container per worker, commands executed inside it. Fast, but one
   execution's files and processes reach the next.
3. A container per execution, through the engine's command-line program.
4. The same through the engine's HTTP API or a client library.
5. A microVM or a hosted sandbox service.

## Decision

Option 3, in a worker of its own: `apps/warren-sandbox`. Warren's core does not depend
on it and its protocol does not change.

- **A task of kind `sandbox.exec`** asks for a profile, a command as an argument array,
  optional standard input, an optional workspace and optional lower limits. It is an
  ordinary task: an agent that creates one proposes it, and a person approves it first
  (ADR 0017).
- **The policy is the operator's file**, read when the worker starts. A profile fixes
  the image (by digest), the programs that may be the first word of the command,
  whether a host directory may be shown, the size of the scratch space, the user and
  the ceilings for time, memory, processors, processes and output. A task may lower a
  limit and never raise one. Unknown fields in a policy or a request are refused.
- **Routing by label.** The worker registers `sandbox:<profile>` for each profile; a
  task asks for it with `requiredLabels`. A profile no worker has is never picked up.
- **Every container** has no network, a read-only root, no capabilities, no way to gain
  privileges, a non-root user, no shared IPC, and limits on memory (no swap),
  processors and processes. `/tmp` is its only writable place, held in memory. Nothing
  of the worker's environment is passed in: not its token, not the execution's
  credential. The image is never pulled by the worker.
- **A workspace** is a host directory shown read-only at `/workspace`. It must resolve,
  after following links, to one of the directories the policy lists or below. The
  container's user needs read permission on it: on a Linux host, files readable by
  others or a profile `user` equal to their owner.
- **What the task sent is never read as an option.** The command goes after the image
  name, where the engine reads none; no shell is involved on the host.
- **The decision is recorded** as a progress event on the task before anything runs:
  profile, program, workspace, network and the limits it got. The result repeats the
  profile, image and limits, with how it ended (`exited`, `timed_out`,
  `out_of_memory`, `cancelled`), the exit code and the output, cut at the limit.
- **A command that exits non-zero is a result, not a failure.** The task fails only
  when the policy refuses it (for good) or the engine cannot run it (retried).

### Repeating is safe

- The container is named after the task. Before starting, a container of that name is
  removed, so a task never has two, however many attempts it takes.
- The container is removed before the handler returns, however it ended.
- At start the worker removes containers carrying its own owner label, which is how a
  crash is cleaned up. Two workers on one host need different owner names.
- A second attempt runs the command again. With no network and no writable host
  directory, the first attempt can have left nothing outside its own container.

## Trade-offs

- **A container is not a security boundary against a determined attacker.** It shares
  the host's kernel. This is for code the operator would run anyway and wants
  contained, not for hostile code. Option 5 remains the answer for that and is not
  built.
- **Read-only workspace.** An execution can run tests and linters over a repository; it
  cannot change it. Tools that write caches outside `/tmp` fail. Returning changed
  files needs artifact storage, which does not exist.
- **About one second per execution** on the machine it was measured on (E12), nearly all
  of it the engine creating and removing the container.
- **Output is capped at 64 KiB per stream** because a result travels in one frame.
- If the worker dies mid-run its container keeps running until that worker starts
  again or the task is retried on the same host.
- Whoever can reach the engine controls the host. The worker has that access; run it
  on a machine that holds nothing else of value, as ADR 0012 already asks of adapters.
- **Running out of memory is partly inferred.** The engine's `OOMKilled` flag stayed
  false in 7% of the runs that hit the limit one at a time (32 of 463) and 18% with four
  at once (213 of 1179), on GitHub's Linux runners with Docker 29.4.2; looking again for
  2.5 seconds never changed it. All of them exited with 137, so that code counts as
  `out_of_memory`. A command that sends itself SIGKILL is reported the same way.
- Limits are enforced by the engine. On Docker Desktop they apply inside its virtual
  machine.

## Security

Tested against real containers: no network interface but loopback, read-only root
mount, empty capability sets including the bounding set, `NoNewPrivs`, non-root user,
no host environment, memory and process limits that hold, a workspace that cannot be
written, an option-like argument that stays an argument, a workspace link that leaves
the allowed directory. Removing any one restriction from the code makes a test fail.

Not tested: kernel exploits, engine vulnerabilities, side channels, a hostile image.
Use images you built or trust; the digest pin stops a name from changing under you, not
a bad image from being chosen.

## Operation

See `apps/warren-sandbox/README.md`: the policy file, pulling images, the owner name.
`sandbox allowed: …` and `sandbox refused: …` appear on the task's events.

## Migration

None. No schema, protocol or core change. An agent adapter gets command execution by
creating `sandbox.exec` tasks; the LangGraph adapter has no tool for it yet.
