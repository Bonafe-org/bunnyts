# ADR 0009 — Provider and model registry, price catalog

- **Status**: Accepted
- **Date**: 2026-12-27

## Problem

Cost estimates need prices. Prices change, differ per model and token type, and an
estimate made last month must still be explainable after they change.

## Alternatives

1. Prices in configuration or code.
2. One mutable price table.
3. Immutable, versioned catalogs with an effective date, entered through the API.

## Decision

Option 3.

- Providers and models are registered by an admin. A catalog may only price registered
  models, which catches typos in model names.
- A catalog version has an effective date, a currency, a source note and a content hash.
  Once stored it cannot change; sending identical content again is accepted.
- Usage is priced with the newest catalog effective at the time of the usage, and the
  record stores which version was used.
- Prices are integers (millionths of a currency unit per million tokens).
- Warren contains no price data. Shipping a list would present stale numbers as facts.

## Trade-offs

- Someone has to enter and update prices by hand.
- One price per token type per model. Tiered prices, batch discounts, long-context
  surcharges and per-request fees cannot be expressed yet.
- A correction to a wrong price is a new version; records priced with the wrong one keep
  it until reconciliation exists.

## Security

Only admins write the registry and catalogs. Any authenticated actor can read the
registry.

## Operation

When a provider changes prices: register new models, load the next catalog version with
the date the change takes effect, and note the source.

## Migration

Additive. Richer price shapes would be new nullable columns or a new price table tied to
the same catalog versions.
