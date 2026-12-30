# ADR 0025 — Browser pages may call the API, from listed origins only

- **Status**: Accepted
- **Date**: 2026-12-30

Numbers 0022 to 0024 are taken by decisions still under review.

## Problem

Every client so far is a program: workers, the LangGraph adapter, `warren-watch`. A
page in a browser cannot be one. Warren sends no cross-origin headers, so a browser
refuses to let a page on another origin read a single response. A web panel, or a
documentation page that shows a local Warren, has no way in.

## Alternatives

1. Allow every origin (`Access-Control-Allow-Origin: *`). Tokens are sent in a header
   and not by the browser itself, so a hostile page still has no token. But any page
   could then probe a Warren on the reader's own machine, read its probes and error
   bodies, and try tokens against it from inside the reader's network.
2. Serve the panel from Warren itself, on the same origin. No cross-origin access at
   all, but the control plane then ships and maintains a user interface, and a page
   hosted elsewhere still cannot connect.
3. Put a proxy in front that adds the headers. Works, and is what an operator would do
   by hand; it moves the same decision into a place Warren cannot check.
4. A list of origins in the configuration, empty by default.

## Decision

Option 4.

- `WARREN_CORS_ORIGINS` is a comma-separated list of origins, written exactly as a
  browser sends them: scheme, host and port. It is empty by default, and then Warren
  behaves as before: no header is added and no preflight is answered.
- Warren refuses to start on `*`, a host pattern, an entry with a path or credentials,
  an entry that is not lower case, a plain `http` origin that is not this machine, and
  more than 16 entries. The error names the position of the entry, not its value.
- A request whose `Origin` is on the list gets `Access-Control-Allow-Origin` with that
  origin, and may read `Retry-After` and `X-Correlation-Id`. Any other request gets
  nothing. Once a list exists every response carries `Vary: Origin`.
- A preflight from a listed origin is answered `204` before authentication, with the
  same answer for every path: methods `GET, POST, PUT`, headers `authorization`,
  `content-type` and `x-correlation-id`. A browser that asks for access to a private
  network is told yes.
- `Access-Control-Allow-Credentials` is never sent. Warren has no cookies; a page sends
  the token itself.
- The worker WebSocket is left out. A browser cannot set the `Authorization` header on
  a WebSocket, so a page could never authenticate there.
- Rate limits apply to preflights and cross-origin requests like to any other. A
  refusal for too many requests is readable by a listed origin, so a page can wait.

## Trade-offs

- Listing an origin is a statement of trust in that page. Whatever script it serves can
  do everything the token typed into it can. Warren cannot check what a page does with
  a token, or whether it keeps it.
- The list is read at start. Changing it needs a restart.
- One list for the whole node. There is no list per project or per actor.
- An origin on `http://localhost` trusts every program on this machine that can serve a
  page on that port.

## Security

- The default is unchanged and tested: without the variable, no response has a
  cross-origin header.
- Cross-origin access adds no authority. Every route still asks for a token and checks
  membership; a listed origin without a token reads `401`.
- A token in a browser is easier to lose than one in a process: extensions, shared
  machines, a script injected into the page. Use an expiring token of an actor with the
  least role that does the job; a reader's token is enough to watch.
- Approving a task from a page needs a person's token with write access. A page that
  holds one can approve whatever it likes. Treat such a page as part of the trusted
  base, and prefer one served from this machine.

## Operations

`docs/operations.md` has the checklist entry. `GET /healthz` is the request a page can
use to find out whether it may connect: it needs no token, and it is only readable when
the page's origin is listed.

## Migration

None. No stored data changes, and nothing changes for a deployment that does not set
the variable.
