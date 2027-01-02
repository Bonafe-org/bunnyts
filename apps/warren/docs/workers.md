# Workers, tasks and leases

## Model

- A **task** is a unit of work in a project: a `kind`, an `input` object, optional
  `requiredLabels`, and a retry limit.
- A **worker** is an actor of kind `worker`. It connects outward to the control plane and
  declares its labels and how many tasks it runs at once (`slots`).
- A **lease** is the temporary right of one worker to run one attempt of a task. It has
  an expiry that heartbeats extend and a **fencing token** equal to the attempt number.
  The database allows at most one live lease per task.

A worker receives a task only if it is a member of the task's project and has every
required label. The oldest eligible task goes first.

## Task states

```
queued ──► leased ──► running ──► succeeded
   ▲          │           │
   │          └───────────┼──► failed      (no attempts left, or a permanent failure)
   └──────────────────────┘                (lease expired, released, or a retryable failure)
queued / leased / running ──► cancelled    (cancel requested)

proposed ──► queued                        (a person approved)
proposed ──► rejected                      (a person rejected)
proposed ──► cancelled                     (withdrawn)
```

A task created by an agent or a worker starts as `proposed` and is not offered to any
worker until a person with write access approves it
([ADR 0017](adr/0017-approval-of-proposed-tasks.md)). Tasks from people and services
start as `queued`.

Every transition is one database transaction and writes a `warren.task.*` event.

## What is guaranteed

- **A task is never held by two workers at once.** A unique index enforces it.
- **A stale worker cannot change a task.** Reports carry the lease id and fencing token;
  a report for a lease that expired, ended, or belongs to an earlier attempt is refused
  and changes nothing.
- **Repeating a report is safe.** A worker that did not get an acknowledgement sends the
  same report again; if it already took effect, it is acknowledged and nothing changes.
- **Execution is at-least-once, not exactly-once.** If a worker stops heartbeating, its
  lease expires and the task runs again elsewhere, while the first worker may still be
  running. Handlers with outside effects must tolerate that.
- **A worker cannot cancel a task by itself.** `cancelled` is accepted only after a
  cancel was requested through the API.

## Lifecycle

1. **Connect.** WebSocket to `GET /v1/worker/connect` with the worker's bearer token and
   subprotocol `warren.worker.v1`. Other actor kinds get `403`.
2. **Hello.** The worker sends labels, slots and any leases it still holds. The reply
   lists which to `keep` and which to `abort`.
3. **Assign.** The control plane sends `assign` with the lease and the task.
4. **Work.** The worker sends `started`, optional `progress`, then `complete` or `fail`.
5. **Heartbeat.** Every `heartbeatMs` the worker lists its leases; they are extended.
   The reply names any that are no longer valid.
6. **Cancel.** The control plane sends `cancel`; the worker stops and sends `cancelled`.
   If it never does, the task becomes cancelled when the lease expires.

### Disconnection

Connecting and disconnecting are recorded as `warren.worker.connected` and
`warren.worker.disconnected` in every project the worker belongs to, with the reason.

A dropped connection does not end leases. Three outcomes:

| Situation                                              | Result                                                      |
| ------------------------------------------------------ | ----------------------------------------------------------- |
| Worker reconnects before expiry and still has the work | Lease kept and extended; the task runs once                 |
| Worker reconnects without the work (it restarted)      | Lease released at once; task requeued                       |
| Worker does not come back                              | Lease expires; task requeued, or failed on its last attempt |

A result produced while offline is kept by the worker and sent again after reconnecting.
A second connection with the same identity replaces the first, and the first stands down.

## Frames

MessagePack, one frame per binary WebSocket message, at most 256 KiB. Schemas:
`src/domain/worker-protocol.ts`. Lease-scoped frames from the worker carry `leaseId`,
`fencing` and a `seq` that the acknowledgement echoes.

A result that would not fit in one frame is not sent: the worker client fails the task
permanently, saying so. Keep results small and put bulk output elsewhere.

| From worker | Fields                                                             |
| ----------- | ------------------------------------------------------------------ |
| `hello`     | `protocol: 1`, `labels`, `slots`, `leases: [{ leaseId, fencing }]` |
| `heartbeat` | `leases: [leaseId]`                                                |
| `started`   | lease                                                              |
| `progress`  | lease, `message?`, `percent?`                                      |
| `complete`  | lease, `result`                                                    |
| `fail`      | lease, `error`, `retryable`                                        |
| `cancelled` | lease                                                              |

| From control plane | Fields                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------ |
| `welcome`          | `workerId`, `heartbeatMs`, `leaseTtlMs`, `keep`, `abort`                                               |
| `assign`           | `leaseId`, `fencing`, `expiresAt`, `credential`, `task: { id, projectId, kind, input, correlationId }` |
| `cancel`           | `leaseId`                                                                                              |
| `heartbeat_ack`    | `abort: [leaseId]`                                                                                     |
| `ack`              | `seq`, `ok`, and `reason` when refused: `stale_lease`, `unknown_lease`, `invalid`                      |

Close codes: `4400` invalid frame or order, `4401` credential revoked or expired, or actor
disabled (the client stops), `4409` replaced by a newer connection,
`4429` too many frames waiting.

## The execution credential

`assign` carries `credential`: a token for that lease only. It works while the lease is
live, for the task's project, and only for `POST` on `usage`, `reservations` (and their
`settle` and `release`) and provider `admissions`. When Warren runs with
`WARREN_EXECUTION_REPOSITORY_READ=true` it may also `GET` the project's repository
index (ADR 0023), and with `WARREN_EXECUTION_PROPOSE_KINDS` it may propose tasks of the
kinds named there, which wait for a person (ADR 0028). Give it to the code that does the
work instead of the worker's own token. The client exposes it as `ctx.credential`, a
`Redacted` that prints as `<redacted>`; call `reveal(ctx.credential)` where the request
is made. Text shaped like a credential in progress, results or errors is masked before
it is stored.

## Writing a worker

`src/workers/client.ts` implements all of the above. `examples/worker.ts` is a complete
process built on it:

```sh
WARREN_WORKER_URL=ws://127.0.0.1:2999/v1/worker/connect \
WARREN_WORKER_TOKEN=wrn_... bun examples/worker.ts
```

A handler receives the task, an `AbortSignal` (cancelled or lease lost) and a `progress`
function, and returns the result object. Throw `PermanentFailure` to fail without retry.

## Limits

- Defaults: heartbeat 10 s, lease 30 s, expiry sweep 2 s.
- Connections live in the memory of one control-plane process.
- No fairness between projects and no priorities: oldest first.
- Progress is stored as events; send it sparingly. Logs and artifacts need object
  storage, which is not built.
- Nothing isolates what a handler does. Do not run untrusted code in a worker yet.
- Without TLS the token is sent in clear. Use a TLS proxy for anything beyond loopback.
