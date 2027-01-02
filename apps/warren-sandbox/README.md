# Bunny Warren sandbox worker

Runs commands for Warren tasks inside locked-down containers
([ADR 0025](../warren/docs/adr/0025-sandboxed-execution.md)). Warren does not depend on
it; it is a worker like any other.

**State**: implemented and tested against real containers on Docker Desktop (Windows)
and on a native Linux engine in CI, there also under gVisor. A plain container is not a
boundary against hostile code; see [Isolation](#isolation).

## What an execution gets

No network. A read-only root. No capabilities and no way to gain privileges. A non-root
user. Limits on time, memory, processors, processes and output. `/tmp` in memory as the
only writable place. Optionally one host directory, read-only, at `/workspace`. None of
the worker's environment.

## Run it

1. Write a policy ([policy.example.json](policy.example.json)). Every image is pinned
   by digest; find one with `docker image inspect --format '{{index .RepoDigests 0}}' <image>`.
2. Pull the images. The worker never pulls and refuses to start without them.
3. Create a `worker` actor in Warren and make it a member of the projects it serves.
4. Start it:

```
WARREN_WORKER_URL=wss://warren.example/v1/worker/connect \
WARREN_WORKER_TOKEN=... \
WARREN_SANDBOX_POLICY=/etc/warren/sandbox.json \
bun start
```

| Variable                | Meaning                                                                                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WARREN_SANDBOX_POLICY` | Path of the policy file                                                                                                                                 |
| `WARREN_SANDBOX_OWNER`  | Name on this worker's containers. Default: the host name. Two workers on one host need different names, or each removes the other's containers at start |
| `WARREN_SANDBOX_SLOTS`  | Executions at once. Default 1                                                                                                                           |
| `WARREN_SANDBOX_DOCKER` | The engine's program. Default `docker`                                                                                                                  |

## Isolation

Each profile has an `isolation`:

| Value                 | The command runs on               | For                                             |
| --------------------- | --------------------------------- | ----------------------------------------------- |
| `container` (default) | the host's kernel                 | code you would run on that machine anyway       |
| `gvisor`              | a kernel of its own in user space | code nobody vouches for, and what an agent asks |

`gvisor` needs a Linux engine with [gVisor](https://gvisor.dev/docs/user_guide/install/)
registered as the runtime `runsc`; Docker Desktop does not have it. The worker does not
start if a profile asks for a runtime the engine lacks, and never falls back to a weaker
one. Keep gVisor updated, as you would a kernel. It makes an escape much harder, not
impossible ([ADR 0030](../warren/docs/adr/0030-kernel-isolation.md)): still give this
worker a machine of its own. Allow at least 32 MB of memory; gVisor's own use counts.

## Ask for an execution

```
POST /v1/projects/<id>/tasks
{
  "kind": "sandbox.exec",
  "requiredLabels": ["sandbox:bun-test"],
  "input": {
    "profile": "bun-test",
    "command": ["bun", "test"],
    "workspace": "/srv/checkouts/my-repo",
    "limits": { "timeoutMs": 60000 }
  }
}
```

A task created by an agent waits for a person to approve it. Agents run by the LangGraph
adapter ask with its [command tools](../warren-langgraph/README.md#running-commands).
The result:

```
{ "outcome": "exited", "exitCode": 0, "stdout": "…", "stderr": "…", "truncated": false,
  "durationMs": 4210, "profile": "bun-test", "isolation": "gvisor", "image": "…", "limits": { … }, "attempt": 1 }
```

`outcome` is `exited`, `timed_out`, `out_of_memory` or `cancelled`. Exit code 137 (killed
by SIGKILL) is reported as `out_of_memory` even when the engine does not say so, because
it sometimes misses the kill; a command that kills itself that way, or a container killed
by hand, therefore reads the same. A non-zero exit
code is a result; the task still succeeds. The task fails for good when the policy
refuses the request, and is retried when the engine could not run it.

## Limits to know

- The workspace is read-only, and changed files cannot be returned.
- The container's user must be able to read the workspace. On a Linux host that means
  files readable by others, or a profile `user` that matches their owner; a directory
  with mode `0700` shows up empty-handed (`Permission denied`).
- Output is kept up to the profile's `outputBytes` per stream, at most 64 KiB.
- About one second of overhead per execution on Docker Desktop (E12).
- If the worker dies its container runs on until the worker starts again.
- Under gVisor a program that needs a system call it lacks fails.
- Access to the engine is control of the host. Give this worker a machine of its own.

## Tests

```
bun test                                              # policy only
WARREN_TEST_DOCKER=1 bun --env-file=../warren/.env test   # containers and a real Warren
```

With `WARREN_TEST_GVISOR=1` the container tests also run under gVisor, which must be
installed. The container tests need the image named in `test/image.ts` pulled first.
