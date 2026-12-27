# ADR 0015 — Credential handling and resistance to guessing

- **Status**: Accepted
- **Date**: 2026-12-27

## Problem

Warren's tokens give access to projects, budgets and workers. Three things can go wrong:
a token or infrastructure password leaks (a log line, an error, a cache, an unencrypted
connection), a leaked token keeps working longer than it should, or someone finds a
token by trying many. ADR 0005 left rate limiting and transport encryption to a proxy.

## Alternatives

1. Keep relying on a proxy for rate limiting and TLS, and on care for logs.
2. Add the `effect` package and use its `Redacted` type for secrets.
3. Build the few needed pieces into Warren: a redacted wrapper, a limiter on failed
   authentication, transport rules that fail closed, and revocation that reaches open
   connections.

## Decision

Option 3.

**Secrets in memory.** The database URL and the NATS password are held in a `Redacted`
wrapper (`src/redacted.ts`). The value lives in a module-private WeakMap, so converting
to a string, JSON, `console.log`, inspection and spreading show `<redacted>`; only
`reveal()` returns it, at the one place it is used. This is the design of Effect's
`Redacted`, written in about thirty lines: the core has no other use for Effect, and
ADR 0001 keeps its dependencies few.

**Tokens.** 32 bytes from the system random generator, stored as sha256 only, read from
the `Authorization` header only (never a URL, cookie or body) and returned once. The log
sink masks anything shaped like a token, so a token a caller puts in a URL path does not
reach the request log. Every response is `Cache-Control: no-store`.

**Guessing.** A token has 256 random bits; guessing one is not feasible at any request
rate. A limiter is added anyway so that failed attempts cost the server little and are
visible: after 10 bad credentials in 60 s from one address, that address gets `429` with
`Retry-After` for 5 minutes. While blocked, the credential is not examined, so a correct
token gets the same answer as a wrong one. A success does not clear the count. The block
is not extended by attempts made during it. A request with no credential is refused but
not counted. The HTTP API and the worker endpoint share one count.

**Transport.** The listener refuses to start on a non-loopback address without a
certificate (`WARREN_TLS_CERT_FILE`, `WARREN_TLS_KEY_FILE`). The worker client and the
LangGraph adapter refuse a Warren URL that is not TLS unless the host is loopback, and
the adapter does not follow redirects. Behind a reverse proxy on the same host,
`WARREN_TRUSTED_PROXY=true` makes the limiter use the last `X-Forwarded-For` entry; it
is refused on a non-loopback listener, where clients could set the header themselves.

**Stolen tokens.** A token used to issue another for the same actor cannot get a later
expiry than its own, so a short-lived token cannot be traded for a permanent one.
Revoking tokens (`revokeOthers`) or disabling an actor closes that worker's open sockets
with code 4401, and the worker client stops instead of retrying.

## Trade-offs

- The limiter is per process and in memory. It is exact for the single control-plane
  process Warren supports today; a restart clears it. Several processes would each
  allow the limit.
- It counts by address. Clients behind one NAT share a count, so one misbehaving client
  can block its neighbours for five minutes. An attacker with many addresses gets the
  limit once per address; the token's size, not the limiter, is what stops that.
- Blocking valid tokens from a blocked address is deliberate: answering them would tell
  an attacker which guess was right.
- `Redacted` stops accidental printing. It does not protect against code that calls
  `reveal`, a heap dump, or the environment the process was started with.

## Security

Not covered here, and still open:

- Connections to PostgreSQL and NATS are not encrypted by Warren. Keep both on the same
  host or a private network.
- A token that expires while its worker is connected keeps that socket until it closes.
- The bootstrap token is supplied as a hash; Warren cannot check that it was random.
- Task inputs, events and knowledge records are stored as given. Secrets put there are
  not detected.
- Per-execution credentials for agents (ADR 0012).

## Operations

New settings: `WARREN_TLS_CERT_FILE`, `WARREN_TLS_KEY_FILE`, `WARREN_TRUSTED_PROXY`.
A `429` with code `too_many_attempts` in the request log means an address is presenting
bad credentials; the log has no address field yet.

## Migration

No schema change. A deployment that bound a non-loopback address without TLS now fails
at startup and must add a certificate or move behind a proxy on loopback. A worker or
adapter configured with `http://` or `ws://` to a remote host now fails at construction.
