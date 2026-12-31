# ADR 0007 — How the typed client reaches projects that aren't BunnyTS apps

- **Status**: Accepted. The build and its test exist; nothing is published
- **Date**: 2026-12-28
- **Supersedes**: n/a

## Context

Components are copied into a project by `bunny add`, as TypeScript source. That
suits an API, which runs on Bun and owns the code. A client is different: it
runs in a Node.js service, a mobile app, or another team's web app, which has
no `bunny.config.json`, may not have Bun, and should not hold a copy of code it
doesn't maintain.

Until now `@bunnyts/client` had only `.ts` entry points, declared Bun as its
only engine, and had never been run outside Bun and a browser. Its docs said it
ran on Node.js.

There are two typed clients. The inferred one (`createTypedClient<typeof
router>`) reads types from the server's source. The generated one (`bunny
client`) writes `client.js` and `client.d.ts` from the running app, and those
files import `@bunnyts/client`.

## Alternatives

1. **Copy only.** A consumer runs `bunny add client`. Needs Bun and the CLI in
   every consuming project, and each holds its own copy.
2. **Generate a client with no imports.** `bunny client` would inline the
   runtime. Every generated client then carries its own transport, and a fix
   means regenerating everywhere.
3. **Build the client into an npm package**, next to the copied component.
   One more artifact to build and test.

## Decision

Alternative 3.

- `tools/build-client.ts` builds the root entry and `./tanstack-query` into
  JavaScript and declarations. The copied component is unchanged, and the
  workspace keeps using the source.
- The built package may not import `@bunnyts/core`, at run time or in its
  types; the build fails if it does. For that, the root entry no longer
  re-exports `generateClient` (still at `@bunnyts/client/codegen`) or core's
  `InferRouter*` types. `./codegen` is not in the built package: it needs
  core's manifest type, and only the CLI calls it.
- Which client to use is decided by what the consumer can see. With the
  server's source in reach (one repository), the inferred client. Otherwise the
  generated one. The docs say so in one place, `docs/client`.
- A runtime counts as supported when a test installs the built package there
  and runs it against a real server. `tools/integration-node.ts` does that for
  Node.js; CI runs it on Node.js 22 and 24, on Linux and Windows.

## Consequences

- Removing two re-exports from the root entry is a breaking change, made before
  the first release.
- The package's types need the DOM library (`fetch`, `Headers`, `BodyInit`).
  A project that only has `@types/node` gets them from there for most names;
  that combination is not tested.
- React Native is not covered by this ADR. `fetchTransport` no longer throws
  where `ReadableStream` is missing, but nothing has run there yet.
- Publishing waits for the `bunnyts` organization on npm.
