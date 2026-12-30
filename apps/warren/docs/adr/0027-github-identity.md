# ADR 0027 — People and agents prove a GitHub account with a token of it

- **Status**: Accepted
- **Date**: 2026-12-30

## Problem

An actor is a name an administrator typed. Nothing ties `lucas` or `planner` to anyone
outside Warren, so a task shows that an actor made it and not who that is. Every
project that uses Warren already has people with GitHub accounts and a GitHub token in
the environment of the tools that work on it. Viewers want to show that account, and
operators want to know that an actor is who it says before it does anything.

## Alternatives

1. A login field the administrator fills in. Simple, and only as true as the typing.
2. Sign-in with GitHub (OAuth) in a browser. Verified, but needs an OAuth application,
   a callback address and a browser session, and does nothing for agents, which have no
   browser.
3. The server holds one GitHub token and looks logins up. It can tell that a login
   exists, not that the caller is its owner.
4. The caller presents a GitHub token once; Warren asks GitHub whose it is.

## Decision

Option 4.

- `POST /v1/actors/:id/github` with `{ "token": "<GitHub token>" }`, callable only by
  the actor itself. Warren calls `GET /user` on GitHub's API with that token and stores
  the answer's `login` and numeric `id` on the actor, with the time. Holding the Warren
  token and the GitHub token together is the proof.
- The GitHub token is used for that one request and is not stored, logged or audited.
  The audit trail records `github.linked` with the login and id.
- `WARREN_GITHUB_IDENTITY=required` is the default: an actor of kind `human` or `agent`
  without a linked account gets `403 github_identity_required` on everything except
  `GET /v1/me` and its own link call. `optional` lifts that and keeps linking available.
- Workers and services are not asked: they are machines, and the administrator made at
  start is a service.
- Several actors may link the same account. An agent linked with a person's token is
  shown as working for that person, which is what it does.
- `GET /v1/me` tells a client its own id, kind, name and account.
- `GET /v1/projects/:id/members` includes each member's account. Events do not: a
  viewer joins the actor of an event to the member list.

Two smaller additions ride along, because the same screens need them:

- A task may carry a `session`: `{ tool, id, label? }`, its creator's own description of
  where it came from. It is stored, put in `warren.task.created`, and never acted on.
  `warren.task.leased` now carries the worker connection's `sessionId`.
- A project may name its GitHub repository (`PUT /v1/projects/:id/repository`, owners
  only, `owner/name`), recorded as `warren.project.repository_set`.

## Trade-offs

- **A link is a fact about one moment.** Warren does not ask GitHub again. A token
  revoked later, or an account renamed or deleted, leaves the stored login as it was.
  The numeric id is kept so a renamed account can still be recognised.
- **It proves a token, not a person at a keyboard.** Whoever holds a token of the
  account can link it. That is the same trust GitHub itself places in the token.
- **Required by default breaks an existing node** until its people and agents link.
  Set `optional` to keep the old behaviour.
- **A new outbound dependency.** Linking fails with `502 github_unavailable` while
  GitHub cannot be reached. Nothing else depends on GitHub.
- **A task's session is a claim.** Any member with write access can write any session
  on a task it creates. It is for orientation, not attribution: the actor of the event
  is the attribution.

## Security

- The token goes to the address in `WARREN_GITHUB_API_URL`, fixed at start (`https`
  unless it is this machine) and never taken from a request. Redirects are refused, so
  the token cannot follow one to another host.
- GitHub's answer is believed only in two fields with fixed shapes; anything else is
  `502`, and none of it is echoed.
- A token GitHub refuses counts as a failed attempt for the caller's address, like a
  wrong Warren token, so the route cannot be used to try tokens.
- The link body is the only body not scanned for credentials, because it is one by
  design; it is limited to 2 KiB and never stored. Every other route still refuses a
  GitHub token in a body.
- Use a token with no permissions (a fine-grained token with no repository access):
  identifying the account needs none, and Warren is then trusted with nothing else.
- A viewer that shows avatars fetches them from GitHub, which then learns which
  accounts that viewer looked at.

## Migration

`0014_github_identity.sql` (0013 is taken by the repository index, in a change still
open), additive: three columns on `actor`, one on `task`, one on
`project`, and one more allowed audit action.

Existing nodes: after upgrading, each person and agent runs `bun run github:link` once
(with `WARREN_TOKEN` and `GITHUB_TOKEN` set), or the operator sets
`WARREN_GITHUB_IDENTITY=optional`.
