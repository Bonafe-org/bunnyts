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

- **Put TLS in front.** Warren speaks plain HTTP and WebSocket. Terminate TLS in a
  reverse proxy and keep Warren on loopback or a private network. Tokens travel in
  headers.
- **Add rate limiting at the proxy.** Warren has none.
- **Never expose NATS or PostgreSQL** beyond the control plane and trusted consumers.
  NATS must keep authentication on, even on loopback.
- **Tokens.** Give each machine and agent its own actor. Issue tokens with an expiry
  where you can (`POST /v1/actors/:id/tokens` with `expiresInSeconds`). After a leak,
  issue a new one with `revokeOthers: true`, or disable the actor
  (`POST /v1/actors/:id/disable`). A worker that is already connected stays connected
  until its socket closes; restart the control plane to cut it off at once.
- **Admins** manage actors, the provider registry, prices and limits. They get no
  project access from being admin.
- **Workers run with their own process's rights.** Do not give a worker handlers that
  execute commands or untrusted code (ADR 0012).
- **Logs** carry ids, never tokens or request bodies. Usage records never contain
  prompts. Knowledge records and task inputs are stored as given: keep secrets out.
- **Budgets are not a spending guarantee.** Keep the provider's own spending limits on.

## Backup and restore

Back up PostgreSQL; that is the whole state. JetStream can be refilled from it.

```sh
pg_dump --format=custom "$WARREN_DATABASE_URL" > warren.dump
pg_restore --clean --if-exists --dbname "$WARREN_DATABASE_URL" warren.dump
```

After restoring into an empty broker, events not yet published go out by themselves,
and already-published history can be replayed with `replay` in `src/events/relay.ts`
(there is no command-line wrapper for it yet). Consumers skip what they already handled.

If an adapter keeps LangGraph checkpoints, back up that schema too; without it,
unfinished agent runs start over.

Restoring has not been rehearsed end to end.

## Upgrade

1. Stop the control plane. Workers reconnect by themselves and keep their running
   tasks if they are back within the lease time (see workers.md).
2. `bun run migrate`. Migrations so far only add things. The runner refuses to continue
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
