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
with code 4401, and so does the expiry of the token that opened the socket. The worker
client stops instead of retrying.

**Execution credentials.** Each lease gets its own token, sent to the worker with the
assignment. It works only while the lease is live, only for the task's project, and only
for reporting usage, holding and settling budget, and pacing model calls. It cannot read
the project, create work, issue tokens or open a worker connection. The worker client
hands it to handlers as a `Redacted`; the LangGraph adapter uses it and no longer holds
the worker's own token. This is item 1 of ADR 0012.

**Connections Warren opens.** A PostgreSQL or NATS server that is not on this machine
must be reached over TLS with its certificate verified: `WARREN_DATABASE_CA_FILE` or
`sslmode=verify-full` for PostgreSQL (`sslmode=require` is refused, because it encrypts
without checking who answers), and `WARREN_NATS_TLS` with an optional
`WARREN_NATS_CA_FILE` for NATS. Otherwise Warren does not start.

**Secrets in stored data.** Credentials are recognised by shape (`src/secrets.ts`:
Warren, Anthropic, OpenAI, GitHub, AWS, Google and Slack keys, private key blocks, and
URLs that carry a password). A request whose body contains one is refused with
`422 secret_detected`, naming the field and never the value. What a worker reports
(progress, result, error) is masked instead of refused, so the work is not lost. The
log sink masks the same shapes.

**Flooding.** All requests from one address are capped per minute
(`WARREN_RATE_LIMIT_PER_MINUTE`, default 1200), before authentication. Health probes
are exempt. Refusals for bad credentials and for rate are logged with the address.

## Trade-offs

- The limiter is per process and in memory. It is exact for the single control-plane
  process Warren supports today; a restart clears it. Several processes would each
  allow the limit.
- It counts by address. Clients behind one NAT share a count, so one misbehaving client
  can block its neighbours for five minutes. An attacker with many addresses gets the
  limit once per address; the token's size, not the limiter, is what stops that.
- Blocking valid tokens from a blocked address is deliberate: answering them would tell
  an attacker which guess was right.
- Refusing bodies by shape can reject a legitimate value that looks like a key. The
  error names the field, and the answer is to store a reference instead.
- `Redacted` stops accidental printing. It does not protect against code that calls
  `reveal`, a heap dump, or the environment the process was started with.

## Security

Still open:

- Recognition by shape finds only the formats listed. A password in free text, or a key
  in a format not listed, is stored as given.
- The bootstrap token is supplied as a hash; Warren cannot check that it was random.
  `bun run token:new` generates one.
- The limits are per process and in memory, as above.
- A handler runs in the worker process and can read that process's memory, including
  the worker's own token. The execution credential limits what code that is only
  handed the task context can do; it is not isolation (ADR 0012, items 2 and 3).
- An execution credential is limited to its project, not to its one task: it can report
  usage or hold budget in the name of another task of the same project.
- TLS to PostgreSQL and NATS was tested against local containers with a private
  authority, not across a real network.

## Operations

Settings: `WARREN_TLS_CERT_FILE`, `WARREN_TLS_KEY_FILE`, `WARREN_TRUSTED_PROXY`,
`WARREN_RATE_LIMIT_PER_MINUTE`, `WARREN_DATABASE_CA_FILE`, `WARREN_NATS_TLS`,
`WARREN_NATS_CA_FILE`. In the request log, `429` with code `too_many_attempts` means an
address is presenting bad credentials and `rate_limited` means it is flooding; both
carry the address.

## Migration

Migration 0008 adds a nullable column to `actor_token`. Behaviour that changes:

- A deployment that bound a non-loopback address without TLS, or reached a remote
  PostgreSQL or NATS without verified TLS, now fails at startup.
- A worker or adapter configured with `http://` or `ws://` to a remote host now fails
  at construction. The adapter no longer takes a token.
- A request that carries a recognised credential in its body is refused.
