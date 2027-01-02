# warren-panel

A web view of one Bunny Warren project as things happen: tasks with every attempt,
workers, the event log, and what a person may do about them. It runs in a browser, on
this machine, on port 2998.

It is a client of Warren's public HTTP API and nothing else. Warren does not depend on
it. It shares the reading and the state of [`warren-watch`](../warren-watch), so both
show the same thing.

Built with HeroUI v3 and HeroUI Pro. Installing needs a HeroUI Pro licence:
`@heroui-pro/react` downloads its files in a postinstall script, with `HEROUI_AUTH_TOKEN`
or a login made with the HeroUI CLI.

## Run it

Warren refuses browser pages unless their origin is listed
([ADR 0029](../warren/docs/adr/0029-browser-clients.md)). Start Warren with:

```sh
WARREN_CORS_ORIGINS=http://127.0.0.1:2998
```

Then:

```sh
bun run start        # builds the page and serves it on http://127.0.0.1:2998
```

Open the address, and give it the Warren address, a project id and a token.

By default Warren asks people and agents for a GitHub account before anything else
([ADR 0027](../warren/docs/adr/0027-github-identity.md)). Link yours once, from a
terminal, in `apps/warren`:

```sh
WARREN_TOKEN=<your token> GITHUB_TOKEN=<a GitHub token with no permissions> bun run github:link
```

The panel never asks for a GitHub token: it would be one more credential in a browser.

| Variable                   | Meaning                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------ |
| `WARREN_PANEL_PORT`        | Port of the page. Default `2998`                                                     |
| `WARREN_PANEL_WARREN_URLS` | Warren addresses the page may call, comma-separated. Default `http://127.0.0.1:2999` |

The page is served on `127.0.0.1` only. That is not configurable: the page handles a
person's token.

## What it shows

- **Totals**: tasks waiting for approval, tasks running, model calls with their
  estimated cost, and how often a call was told to wait.
- **Tasks**: state, attempt, progress. Those waiting for a person come first. Each shows
  who created it, with the picture and login of their GitHub account when one is linked,
  the tool and session the creator said it came from, and the worker and worker
  connection that took it.
- **A member's part in the project**, on pressing their picture: tasks created,
  approvals, rejections, cancellations and messages, their latest events, and a link to
  their commits on GitHub when the project names a repository
  (`PUT /v1/projects/:id/repository`).
- **Workers** of the project: online or not, and busy slots.
- **Events**, newest first, each opening to the stored envelope as JSON. The filter can
  show only what a person did.

## What a person can do

All of these need a person's token with write access. With a reader's token the panel
only shows.

- **Approve or reject** a task an agent proposed. The stored input is shown first, and
  approving stays disabled until all of it has been on screen. Every action is pressed
  twice: the first press asks, the second acts.
- **Cancel** a task that is queued or running.
- **Send a message** to everyone, to chosen members, or about one task
  ([ADR 0026](../warren/docs/adr/0026-human-interventions.md)). Members are picked from
  a searchable list and shown as tags that can be removed. Each chosen member gets a
  message of their own; if some cannot be reached, those stay chosen for another try.

Events caused by a person (messages, decisions, cancellations) carry a `person` mark.

## The token

- It is typed into a password field and kept in the memory of the tab. It is not
  written to storage, to the address bar or to a log. Reloading the page forgets it.
- It is sent in the `Authorization` header only, to the address in the form, which must
  be this machine or `https`. Redirects are refused.
- The page's Content Security Policy lets it load its own files, call the Warren
  addresses it was started with, and load pictures from
  `avatars.githubusercontent.com`. It cannot load script from anywhere else, be framed,
  or post a form.
- Pictures are requested from GitHub without a referrer and without the token. GitHub
  still sees which accounts' pictures this browser asked for.
- Event text is drawn as text. Nothing from an event becomes markup.

A browser is a weaker place for a token than a process. Prefer an expiring token, and a
reader's token when you only watch.

## How it gets the data

Like `warren-watch`: it reads the project's event log from the beginning, then asks for
what is new once a second, and reads the workers every three seconds. The same limits
apply; see [its README](../warren-watch/README.md#what-it-cannot-show).

Known limits:

- A message about a task appears in the event list, not yet in that task's timeline.
- A member's counts come from the events the page holds (the latest 500 of the project
  and the latest 300 of each task), not from the whole history.
- A task's session is what its creator wrote. Warren stores it and does not check it.
- An agent linked with a person's GitHub token is shown with that person's account.
- The page is large (about 1 MB of script and 1 MB of styles before compression),
  because it carries the component library.
- Tested in one Chromium browser on Windows.

## Using it in another page

`bunny-warren-panel/panel` exports `<WarrenPanel>`, `bunny-warren-panel/client` the
client, and `bunny-warren-panel/session` the store. A page in another language passes the
connection form's words as `connectCopy`, with the shape of `CONNECT_COPY` in
`bunny-warren-panel/copy`; the live view is in English only. The host page needs Tailwind CSS v4
with `@heroui/styles` and `@heroui-pro/react/css`, and its origin in Warren's
`WARREN_CORS_ORIGINS`.

## Test

```sh
bun --env-file=../warren/.env test
```

Unit tests always run. The integration test starts a real Warren against the test
database and is skipped without `WARREN_TEST_DATABASE_URL`.
