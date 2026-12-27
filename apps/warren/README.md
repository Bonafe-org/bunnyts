# Bunny Warren

Coordination layer for engineering work done by humans, AI agents and machines. Git
versions the source code; Warren records and distributes what happens around it: test
runs, builds, findings, tasks.

Warren lives in this monorepo for now but does not use it: nothing here imports
`@bunnyts/*` (a test enforces that), so the directory can move to its own repository.

## Status

Foundation, worker lifecycle and usage accounting. Implemented:

- Actors (human, agent, worker, service) with hashed bearer tokens.
- Projects and per-project roles (owner, member, reader).
- A versioned event envelope, an append-only event log in PostgreSQL, and a
  transactional outbox relayed to NATS JetStream.
- Durable consumers that handle each event once per consumer.
- Tasks, workers and leases: workers connect outward over WebSocket, receive tasks,
  report progress and results, honour cancellation, and recover after disconnects.
- Usage ledger for AI consumption: idempotent reports per model invocation, token
  dimensions kept apart, cost estimated from a versioned price catalog.
- Budgets per project, agent and task, with transactional reservations so concurrent
  agents cannot spend the same remaining budget.
- HTTP API, JSON logs with correlation ids, OpenTelemetry spans (no-op until an SDK is
  registered).

Not implemented yet: execution isolation, artifacts, knowledge records, GitHub
integration, a dashboard, token rotation endpoints. See [docs/architecture.md](docs/architecture.md).

## Run it

Requires Bun 1.5+ and Docker.

```sh
cp .env.example .env          # then replace every CHANGE_ME
docker compose up -d          # PostgreSQL on 127.0.0.1:5442, NATS on 127.0.0.1:4232
bun run migrate               # safe to repeat
bun run start                 # API on 127.0.0.1:7500
```

Bun loads `.env` by itself. To get a first admin token, generate a token and its hash
with the one-liner in `.env.example`, set `WARREN_BOOTSTRAP_TOKEN_SHA256`, and restart.

## API

All routes except the two probes need `Authorization: Bearer <token>`.

| Route                                       | Who           | Does                                                                                            |
| ------------------------------------------- | ------------- | ----------------------------------------------------------------------------------------------- |
| `GET /healthz`                              | anyone        | Process is up                                                                                   |
| `GET /readyz`                               | anyone        | Database and broker reachable                                                                   |
| `POST /v1/actors`                           | admin         | Creates an actor; returns its token once                                                        |
| `POST /v1/projects`                         | any actor     | Creates a project; the caller becomes owner. Repeat with the same slug returns the same project |
| `GET /v1/projects/:id`                      | member        | Reads a project                                                                                 |
| `PUT /v1/projects/:id/members/:actorId`     | owner         | Sets a role                                                                                     |
| `POST /v1/projects/:id/events`              | owner, member | Appends an event. Repeat with the same `id` stores nothing                                      |
| `GET /v1/projects/:id/events?after=&limit=` | member        | Pages through events in order                                                                   |

Being an admin gives no access to projects. Access comes from membership only.

## Test

```sh
bun test
```

Unit tests always run. Integration tests need the compose services and the
`WARREN_TEST_*` variables from `.env.example`; without them they are skipped with a
warning. They truncate the test database, and refuse any database whose name does not
end in `_test`.

## Documents

- [Architecture and limits](docs/architecture.md)
- [Event contract](docs/events.md)
- [Workers, tasks and leases](docs/workers.md)
- [Resource Governor](docs/governor.md)
- [LangGraph adapter](../warren-langgraph/README.md): runs agent workflows as tasks, outside this app
- [Decision records](docs/adr/)
- [Experiments](docs/experiments/README.md)
