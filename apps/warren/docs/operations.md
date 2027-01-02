# Operating Warren

How to run, secure, back up and upgrade it. Read [readiness.md](readiness.md) first:
Warren has only been run on one development machine.

## What runs

| Piece                                              | Needs                                                           |
| -------------------------------------------------- | --------------------------------------------------------------- |
| Control plane: one Bun process (`bun src/main.ts`) | Bun 1.5+, PostgreSQL 17, NATS 2.x with JetStream                |
| Workers: any number of processes, anywhere         | Outbound access to the control plane; no open port              |
| PostgreSQL                                         | Holds everything that matters                                   |
| NATS JetStream                                     | Distributes events to consumers. Can be rebuilt from PostgreSQL |

Run exactly one control-plane process. Worker connections live in its memory, so a
second one would not see them.

## Configuration

Environment variables; see `.env.example`. The process refuses to start if one is
missing or malformed, and names the variable without printing its value.

| Variable                                                      | Purpose                                                        |
| ------------------------------------------------------------- | -------------------------------------------------------------- |
| `WARREN_DATABASE_URL`                                         | PostgreSQL connection                                          |
| `WARREN_NATS_URL`, `WARREN_NATS_USER`, `WARREN_NATS_PASSWORD` | Broker connection                                              |
| `WARREN_HTTP_HOST`, `WARREN_HTTP_PORT`                        | Where the API listens. Default is loopback                     |
| `WARREN_BOOTSTRAP_TOKEN_SHA256`                               | Hash of the first admin token. Remove it after the first start |

## First start

```sh
bun run migrate     # safe to repeat; checks that applied migrations were not edited
bun run start
```

Create the first admin with the bootstrap hash, then use that token to create actors
(`POST /v1/actors`). Each token is shown once.

## Security checklist

- **Encrypt the connection.** Tokens travel in headers. Either give Warren a certificate
  (`WARREN_TLS_CERT_FILE`, `WARREN_TLS_KEY_FILE`) or keep it on loopback behind a reverse
  proxy that terminates TLS. Warren refuses to start on a non-loopback address without
  a certificate, and its worker client and adapter refuse a remote URL that is not TLS.
- **Failed logins are limited** per client address: 10 bad credentials in 60 s block
  the address for 5 minutes (`429`, `Retry-After`). Behind a proxy on the same host set
  `WARREN_TRUSTED_PROXY=true`, or every client shares the proxy's address; never set it
  without such a proxy. All requests are capped as well, at
  `WARREN_RATE_LIMIT_PER_MINUTE` per address (default 1200). Both limits are per process
  and in memory (ADR 0015).
- **Agents cannot read the repository index unless you allow it.**
  `WARREN_EXECUTION_REPOSITORY_READ=true` lets the code of a running task read paths,
  symbol names and imports of its own project's repositories, and nothing else. Leave
  it off where those names are themselves sensitive (ADR 0023).
- **Agents cannot ask for other tasks unless you name the kinds.**
  `WARREN_EXECUTION_PROPOSE_KINDS=sandbox.exec` lets a running task propose commands for
  the sandbox worker. Each waits for a person (ADR 0028). List only kinds whose worker
  is safe to run on input an agent wrote.
- **Never expose NATS or PostgreSQL** beyond the control plane and trusted consumers.
  NATS must keep authentication on, even on loopback. If either is on another machine,
  Warren requires verified TLS to it: `WARREN_DATABASE_CA_FILE` (or
  `sslmode=verify-full`), and `WARREN_NATS_TLS=true` with `WARREN_NATS_CA_FILE` for a
  private authority.
- **Browser pages are refused by default.** A page on another origin can read nothing
  until its origin is in `WARREN_CORS_ORIGINS` (comma-separated, exact, `https` unless
  it is this machine; ADR 0029). List only pages you would hand a token to: the page's
  script can do whatever that token can. Give people who only watch a reader's token
  with an expiry.
- **People and agents link a GitHub account** before they can do anything
  (`WARREN_GITHUB_IDENTITY=required`, the default; ADR 0027). Each runs
  `bun run github:link` once, with `WARREN_TOKEN` and `GITHUB_TOKEN` set. Warren asks
  GitHub whose token it is, keeps the login and id, and does not keep the token. Use a
  GitHub token with no permissions. Workers and services are not asked. With
  `optional`, nothing ties an actor to anyone outside Warren. Warren must be able to
  reach `api.github.com` for linking, and for nothing else.
- **Tokens.** Give each machine and agent its own actor. Issue tokens with an expiry
  where you can (`POST /v1/actors/:id/tokens` with `expiresInSeconds`). After a leak,
  issue a new one with `revokeOthers: true`, or disable the actor
  (`POST /v1/actors/:id/disable`). Both close that worker's open connections at once.
  A token used to issue another for the same actor cannot extend its own expiry. A
  socket is also closed when the token that opened it expires. Generate the bootstrap
  token with `bun run token:new`.
- **Audit trail.** `GET /v1/audit` (admin) lists every actor created or disabled and
  every token issued or revoked, with who did it. `?actor=<id>` narrows it to one
  actor. A token appears as the first 12 hex digits of its SHA-256 (ADR 0018).
- **Agent code gets the execution credential**, not the worker's token (workers.md).
- **Admins** manage actors, the provider registry, prices and limits. They get no
  project access from being admin.
- **Workers run with their own process's rights.** Do not give a worker handlers that
  execute commands or untrusted code (ADR 0012).
- **Logs** carry ids, never tokens or request bodies; text shaped like a credential is
  masked. Usage records never contain prompts.
- **Secrets in data.** A request body that contains a recognised credential is refused
  (`422 secret_detected`), and one in a worker's report is masked. Only known formats
  are recognised: keep secrets out of task inputs, events and knowledge records anyway.
- **The repository index is written by indexers, not agents** (ADR 0022). Give the
  indexer its own `service` actor with the member role. The index holds names and
  paths taken from source code: treat them as data.
- **Budgets are not a spending guarantee.** Keep the provider's own spending limits on.

## Backup and restore

Back up PostgreSQL; that is the whole state. JetStream can be refilled from it.

```sh
pg_dump --format=custom "$WARREN_DATABASE_URL" > warren.dump
pg_restore --clean --if-exists --dbname "$WARREN_DATABASE_URL" warren.dump
```

Restore into a new, empty database rather than over the old one, check it, then point
Warren at it.

If the broker is empty as well, refill it before starting the control plane:

```sh
bun run replay --all      # or: bun run replay <projectId>
bun run start
```

Events that were never published go out by themselves; `replay` queues the ones that
were. In that order each event is published once. Replaying while the control plane
runs publishes some events twice: consumers skip what they already handled, but the
stream keeps both copies (E7).

If an adapter keeps LangGraph checkpoints, back up that schema too; without it,
unfinished agent runs start over.

Restoring was rehearsed on one machine with a few thousand rows (E7): the copy was
complete, needed no migration, accepted existing tokens and refilled an empty broker.
It has not been rehearsed with a database of realistic size, with writes in progress
during the dump, or with workers reconnecting afterwards.

## Sharing budgets with another node

Set `WARREN_UPSTREAM_URL` and `WARREN_UPSTREAM_TOKEN` on a node whose projects defer
their budgets to another node, then attach each project (governor.md, ADR 0020).

- `GET /v1/projects/:id/upstream`: `usagePending` and `closingsPending` should return
  to zero within seconds. If they keep growing, the other node is unreachable or
  refuses this node's token; reservations on the project are refused meanwhile.
- `usageRejected` above zero is spending the other node does not know about. The
  control plane logs `upstream refused a usage record` with the status.
- Back up each node's database separately. Restoring a peer from an old backup can
  resend usage the other node already has; it is deduplicated by id.

## Retention

Events and identity audit records are removed after 30 days. Change that with
`WARREN_EVENT_RETENTION_DAYS` and `WARREN_AUDIT_RETENTION_DAYS`; 0 keeps them forever.
The control plane applies it at start and every hour, and gives the stream the same
maximum age. See ADR 0019 for what is kept regardless of age.

- The first start after setting a limit removes everything already older than it. Take
  a backup first if that history matters.
- `replay` and the events endpoint reach back only as far as the limit.
- Thirty days is short for an audit trail; raise the audit limit if you need to
  investigate older changes.
- Tasks, budgets, usage records and knowledge are state and are never removed.

## Upgrade

1. Stop the control plane. Workers reconnect by themselves and keep their running
   tasks if they are back within the lease time (see workers.md).
2. `bun run migrate`. Migrations so far only add things and delete no rows. The runner refuses to continue
   if an applied migration file has changed.
3. Start the control plane.

There is no rollback of migrations. Take a backup before upgrading.

## Health and what to watch

- `GET /healthz`: the process is up. `GET /readyz`: database and broker reachable, with
  the outbox backlog.
- Outbox backlog that keeps growing: the broker is down or the relay is stuck. The API
  keeps accepting events meanwhile.
- `dead_event` rows: an event a consumer could not handle after its retries.
- `unpricedRequests` in usage summaries and budgets: the price catalog is behind.
- `warren.reservation.denied` events: a budget is refusing work.
- Provider cooldowns in `GET /v1/governor/providers/:id/limits`.

Metrics are defined through the OpenTelemetry API and export nothing until an SDK is
registered in the process. That path is untested.

## Stopping

SIGINT or SIGTERM closes the listener, the relay, the broker connection and the
database pool. Tasks stay leased to their workers; leases that are not renewed expire
and the tasks are requeued.
