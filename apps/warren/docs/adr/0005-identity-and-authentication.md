# ADR 0005 — Identity and authentication for the foundation

- **Status**: Accepted (interim)
- **Date**: 2026-12-27

## Problem

Every action needs an accountable actor, and agents must not borrow a human's access.
No identity provider is integrated yet.

## Alternatives

1. No authentication until an identity provider is chosen.
2. One shared API key.
3. Per-actor bearer tokens, hashed at rest, with project membership for authorization.
4. GitHub App or OIDC now.

## Decision

Option 3, as a floor that later providers build on.

- Actors have a kind: human, agent, worker or service.
- A token is 32 random bytes, shown once, stored as SHA-256 and looked up by hash.
- Authorization is project membership with a role. `is_admin` only allows creating
  actors; it grants no project access.
- Failures are indistinguishable: missing, unknown, expired, revoked and disabled all
  return the same 401.

## Trade-offs

- Tokens do not expire unless an expiry is set in the database, and there is no rotation
  or revocation endpoint yet.
- Roles are coarse. Per-action and per-resource permissions for agents come with agent
  integration.
- Workers will need stronger identity (short-lived credentials or mTLS); that is decided
  with the worker protocol.

## Security

A database leak exposes hashes of high-entropy tokens, not usable tokens. A leaked token
is valid until revoked by hand. Tokens are never logged.

## Operation

The first admin comes from `WARREN_BOOTSTRAP_TOKEN_SHA256`; only the hash is configured.

## Migration

External identity providers will map to actors; tokens issued here remain one credential
type among others.
