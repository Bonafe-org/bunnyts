# Bunny Warren

Coordination layer for engineering work done by humans, AI agents and machines. Git
versions the source code; Warren records and distributes what happens around it: test
runs, builds, findings, tasks.

Warren lives in this monorepo for now but does not use it: nothing here imports
`@bunnyts/*` (a test enforces that), so the directory can move to its own repository.

## Status

Implemented:

- Actors (human, agent, worker, service) with hashed bearer tokens.
- Projects and per-project roles (owner, member, reader).
- A versioned event envelope, an append-only event log in PostgreSQL, and a
  transactional outbox relayed to NATS JetStream.
- Retention: events and audit records are removed after 30 days by default (ADR 0019).
- Durable consumers that handle each event once per consumer.
- Tasks, workers and leases: workers connect outward over WebSocket, receive tasks,
  report progress and results, honour cancellation, and recover after disconnects.
- Usage ledger for AI consumption: idempotent reports per model invocation, token
  dimensions kept apart, cost estimated from a versioned price catalog.
- Budgets per project, agent and task, with transactional reservations so concurrent
  agents cannot spend the same remaining budget.
- Commands run for a task in a container per execution: no network, read-only, under
  limits and an operator's policy, in a separate worker
  ([warren-sandbox](../warren-sandbox/README.md), ADR 0025), on gVisor if the profile asks (ADR 0030).
- Budgets shared between Warren nodes: a project can defer its budgets to the same
  project on another node, which then decides for all of them (ADR 0020).
- Messages from a person to a project, a member or a task, which no agent can write.
- GitHub identity: people and agents link the GitHub account of a token they present,
  and by default can do nothing before that. A task can say which tool and session it
  came from, and a project which repository it is about.
- Knowledge records that go from observed to proposed to verified by a person, and
  structured experiment records.
- A repository index: files, the symbols they declare and what they import, written by
  an indexer and queried by name, by file and along the import graph. No file contents.
- Pacing of model calls against provider rate limits, with priority classes and a
  shared cooldown when a provider says to slow down.
- HTTP API, JSON logs with correlation ids, OpenTelemetry spans (no-op until an SDK is
  registered).

Not implemented yet: artifacts, GitHub integration beyond linked accounts, model routing and forecasting. See [docs/architecture.md](docs/architecture.md).

## Run it

Requires Bun 1.5+ and Docker.

```sh
cp .env.example .env          # then replace every CHANGE_ME
docker compose up -d          # PostgreSQL on 127.0.0.1:5442, NATS on 127.0.0.1:4232
bun run migrate               # safe to repeat
bun run start                 # API on 127.0.0.1:2999
```

Bun loads `.env` by itself. To get a first admin token, generate a token and its hash
with the one-liner in `.env.example`, set `WARREN_BOOTSTRAP_TOKEN_SHA256`, and restart.

## API

All routes except the two probes need `Authorization: Bearer <token>`.

| Route                                                                                                | Who                                                                 | Does                                                                                                                                                                                                             |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /healthz`                                                                                       | anyone                                                              | Process is up                                                                                                                                                                                                    |
| `GET /readyz`                                                                                        | anyone                                                              | Database and broker reachable                                                                                                                                                                                    |
| `POST /v1/actors`                                                                                    | admin                                                               | Creates an actor; returns its token once                                                                                                                                                                         |
| `POST /v1/actors/:id/tokens`                                                                         | admin, or the actor itself                                          | Issues a new token, optionally expiring, optionally revoking the others                                                                                                                                          |
| `POST /v1/actors/:id/disable`                                                                        | admin                                                               | Stops an actor from authenticating                                                                                                                                                                               |
| `POST /v1/actors/:id/github`                                                                         | the actor itself                                                    | Links the actor to the GitHub account of the token in the body, after asking GitHub ([ADR 0027](docs/adr/0027-github-identity.md))                                                                               |
| `GET /v1/me`                                                                                         | any actor                                                           | The caller's id, kind, name and GitHub account                                                                                                                                                                   |
| `GET /v1/audit?after=&limit=&actor=`                                                                 | admin                                                               | Who created, disabled or re-credentialed which actor, oldest first (ADR 0018)                                                                                                                                    |
| `POST /v1/projects`                                                                                  | any actor                                                           | Creates a project; the caller becomes owner. Repeat with the same slug returns the same project                                                                                                                  |
| `GET /v1/projects/:id`                                                                               | member                                                              | Reads a project                                                                                                                                                                                                  |
| `PUT /v1/projects/:id/repository`                                                                    | owner                                                               | Names the project's GitHub repository as `owner/name`, or clears it                                                                                                                                              |
| `GET /v1/projects/:id/members`                                                                       | member                                                              | Lists the members: id, kind, name, role and GitHub account                                                                                                                                                       |
| `PUT /v1/projects/:id/members/:actorId`                                                              | owner                                                               | Sets a role                                                                                                                                                                                                      |
| `POST /v1/projects/:id/events`                                                                       | owner, member                                                       | Appends an event. Repeat with the same `id` stores nothing                                                                                                                                                       |
| `GET /v1/projects/:id/events?after=&limit=`                                                          | member                                                              | Pages through events in order                                                                                                                                                                                    |
| `POST /v1/projects/:id/tasks`, `GET .../tasks/:taskId`, `POST .../tasks/:taskId/cancel`              | owner, member; member                                               | Creates, reads and cancels a task ([workers.md](docs/workers.md)); a person approves or rejects one an agent proposed with `.../approve`, `.../reject` ([ADR 0017](docs/adr/0017-approval-of-proposed-tasks.md)) |
| `POST /v1/projects/:id/interventions`                                                                | a person who is owner or member                                     | Sends a message to the project, a member or a task, stored as an event in the person's name ([ADR 0026](docs/adr/0026-human-interventions.md))                                                                   |
| `GET /v1/projects/:id/workers`                                                                       | member                                                              | Workers that can serve the project                                                                                                                                                                               |
| `GET /v1/worker/connect`                                                                             | worker                                                              | WebSocket for workers                                                                                                                                                                                            |
| `POST /v1/projects/:id/usage`, `GET .../usage/summary`                                               | owner, member; member                                               | Reports a model invocation; usage and estimated cost by model, agent, task, provider or source                                                                                                                   |
| `PUT /v1/projects/:id/budgets/:budgetId`, `GET .../budgets`                                          | owner; member                                                       | Sets a limit; shows limits with what is used and reserved                                                                                                                                                        |
| `PUT /v1/projects/:id/upstream`, `GET .../upstream`                                                  | owner; member                                                       | Defers the project's budgets to the same project on another node; shows it and the forwarding queues (ADR 0020)                                                                                                  |
| `POST /v1/projects/:id/reservations`, `.../:id/settle`, `.../:id/release`                            | owner, member                                                       | Sets capacity aside before an execution spends, then returns the rest                                                                                                                                            |
| `POST /v1/projects/:id/knowledge`, `.../:kid/{evidence,propose,verify,reject}`, `GET .../knowledge`  | owner, member; verify and reject need a human who is not the author | Claims about the project, their evidence, and whether a person checked them                                                                                                                                      |
| `PUT /v1/projects/:id/experiments/:eid`, `.../{start,complete,abandon}`, `GET .../experiments`       | owner, member                                                       | Structured experiment records                                                                                                                                                                                    |
| `POST /v1/projects/:id/repositories`, `.../:rid/snapshots`, `.../:sid/{batch,complete,abandon}`      | owner, member; never an agent                                       | Writes the repository index in runs; files a run did not see are removed when it completes (ADR 0022)                                                                                                            |
| `GET /v1/projects/:id/repositories`, `.../:rid`, `.../:rid/files`                                    | member                                                              | Repositories; the last complete run and the one in progress; files with their hashes                                                                                                                             |
| `GET .../repositories/:rid/{symbols,outline,dependencies,dependents,impact,duplicates}`              | member                                                              | Symbol search by name, a file's outline, what it imports, what imports it, transitive dependents, duplicate candidates                                                                                           |
| `GET /v1/governor/providers`, `PUT /v1/governor/providers/...`, `PUT /v1/governor/catalogs/:version` | any actor; admin                                                    | Provider and model registry, price catalogs                                                                                                                                                                      |
| `PUT /v1/governor/providers/:id/limits/:model`, `GET .../limits`                                     | admin; any actor                                                    | Provider rate limits and their use in the last minute                                                                                                                                                            |
| `POST /v1/governor/providers/:id/admissions`, `.../admissions/:id`                                   | project owner, member                                               | Asks to make a model call now; reports how it ended                                                                                                                                                              |

The governor routes are described in [governor.md](docs/governor.md), knowledge and
experiments in [knowledge.md](docs/knowledge.md), the repository index in
[repository.md](docs/repository.md).

People and agents must link a GitHub account first, or every other route answers
`403 github_identity_required` (`WARREN_GITHUB_IDENTITY`, [ADR 0027](docs/adr/0027-github-identity.md)):

```sh
WARREN_TOKEN=<token> GITHUB_TOKEN=<a GitHub token with no permissions> bun run github:link
```

Being an admin gives no access to projects. Access comes from membership only.

A page in a browser can call these routes only when its origin is listed in
`WARREN_CORS_ORIGINS`, which is empty by default
([ADR 0029](docs/adr/0029-browser-clients.md)).

## Test

```sh
bun test
```

Unit tests always run. Integration tests need the compose services and the
`WARREN_TEST_*` variables from `.env.example`; without them they are skipped with a
warning. They truncate the test database, and refuse any database whose name does not
end in `_test`.

CI starts the same compose services in its `warren` job and runs these tests and the
`warren-langgraph`, `warren-watch` and `warren-panel` ones there; a skipped test fails that job.

## Watching a project

[`apps/warren-watch`](../warren-watch) is a terminal view of a project as things happen:
workers, tasks with every attempt, and each event in full. It uses this API only.

[`apps/warren-panel`](../warren-panel) is the same view in a browser, on port 2998. A
person can also approve, reject and cancel tasks there, and send messages.

## Documents

- [Readiness: what is tested, measured and missing](docs/readiness.md)
- [Operating it](docs/operations.md)
- [Architecture and limits](docs/architecture.md)
- [Event contract](docs/events.md)
- [Workers, tasks and leases](docs/workers.md)
- [Resource Governor](docs/governor.md)
- [Knowledge and experiments](docs/knowledge.md)
- [Compute: deterministic work without a model](docs/compute.md)
- [Repository index](docs/repository.md)
- [LangGraph adapter](../warren-langgraph/README.md): runs agent workflows as tasks, outside this app
- [Decision records](docs/adr/)
- [Experiments](docs/experiments/README.md)
