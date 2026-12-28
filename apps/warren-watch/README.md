# warren-watch

A terminal view of one Bunny Warren project as things happen: workers, tasks with every
attempt, and the event log with the full content of each event.

It is a client of Warren's public HTTP API and nothing else. Warren does not depend on
it, and it needs no access to the database or the broker.

```sh
WARREN_TOKEN=<token> bun src/main.tsx --url https://warren.example --project <project id>
```

The token is read from `WARREN_TOKEN` only. A token on the command line is refused,
because command lines are visible to other users of the machine. Any member of the
project can watch; a read-only membership is enough.

| Option            | Meaning                                                                    |
| ----------------- | -------------------------------------------------------------------------- |
| `--project <id>`  | Project to watch (or `WARREN_PROJECT`)                                     |
| `--url <url>`     | Warren API (or `WARREN_URL`; default `http://127.0.0.1:7500`)              |
| `--interval <ms>` | How often to ask for new events (default 1000, minimum 250)                |
| `--plain`         | One line per event; chosen automatically when the output is not a terminal |
| `--json`          | One complete event per line, exactly as Warren stored it                   |
| `--no-emoji`      | Plain symbols instead of emoji (automatic in the old Windows console)      |

## What it shows

- **Workers** of the project: online or not, busy slots, labels, when last seen, and
  when each last connected or left and why.
- **Pacing** of model calls: each time a call was told to go or to wait, for how long
  and why, and how it ended. Waits are counted on the attempt that asked.
- **Tasks**: state, current attempt, worker, progress, tokens used. Unfinished first,
  and those waiting for approval before all others.
- **Approval**: open a task an agent proposed, read the input a worker would be given,
  then `a` to approve or `r` to reject, confirmed with `y`. Warren accepts this only
  from a person's token with write access; everything else in the viewer is read-only.
- **Events**: time, sequence number, who caused it, a one-line summary and the type.
- **Task details** (`tab` to the task panel, `enter`): every attempt with its worker,
  lease, times, outcome and reason, and the task's whole timeline.
- **Event details** (`enter` on an event): the stored envelope as JSON, including
  payload, context, correlation and causation ids.

Keys: `tab` switches panel, `↑` `↓` select, `enter` opens details, `esc` goes back,
`space` pauses the event list, `f` filters it by topic, `q` quits.

## How it gets the data

It reads the project's event log from the beginning (`GET /v1/projects/:id/events`),
then asks for what is new once a second. Reading from the beginning is what makes the
state of tasks that started earlier correct. Workers are read every three seconds.

- New events appear within the polling interval, not instantly.
- A project with a very long history takes a while to catch up; the header says so.
- It reconnects by itself. It stops only when the token is refused or has no access.
- The last 500 events are kept for the list, and the last 300 per task for its timeline.
  Totals and task state cover everything read.

## What it cannot show

Only what Warren records as project events, plus the worker list. These pass through
Warren but are not events, so no client of the API can see them:

- heartbeats and lease renewals (the worker list shows their effect, a few seconds
  late);
- a worker lost because the server itself stopped: nothing is recorded until it
  connects again;
- model calls that never asked Warren for admission;
- refused logins and rate limiting, which are in the server's log only;
- activity in other projects, and actors or tokens being created.

Cost figures are estimates from entered list prices, never a bill.

## Safety

Event text comes from whoever wrote the event. Control and escape characters are
replaced before anything is drawn, so an event cannot move the cursor or recolour the
screen. The client refuses a remote URL that is not TLS and does not follow redirects.

## Test

```sh
bun --env-file=../warren/.env test
```

Unit tests always run. The integration tests start a real Warren against the test
database and are skipped without `WARREN_TEST_DATABASE_URL`.
