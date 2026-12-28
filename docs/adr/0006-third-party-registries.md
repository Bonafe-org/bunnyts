# ADR 0006 — Trust in third-party registries

- **Status**: Accepted. Nothing is implemented yet
- **Date**: 2026-12-27
- **Supersedes**: n/a

## Context

`bunny add` copies source code into a project. `registryUrl` in
`bunny.config.json` can already point to another registry, but only in place of
ours. Each file in a manifest has a SHA-256, which the CLI checks before writing.

## Problem

That hash comes from the same server as the file, so it finds a corrupted
download, not a malicious one. Whoever controls the server, or its domain, can
put code in every project that runs `bunny add` or `bunny update`. With several
registries there's a second risk: one of them could offer its own `core`.

## Alternatives

1. **HTTPS only**, as today. Nothing to manage. Doesn't help if the server or
   the domain is taken over.
2. **Distribute through npm.** Signatures and accounts exist already. Components
   would become packages again, and copying them is the point of BunnyTS.
3. **Sigstore.** No keys to keep. Needs an identity provider and a public log,
   which a company's private registry may not be able to use.
4. **A signature with a key that the project pins.** Works offline and
   privately, with the Ed25519 that Bun has built in. Someone has to keep a key.

## Decision

Alternative 4, with these rules:

- **Named registries.** `registries` in `bunny.config.json` maps a name such as
  `@acme` to a URL and one or more public keys. Its components are
  `@acme/billing`. A name without a prefix always means our registry.
- **Signed manifests.** The signature covers the manifest's exact bytes, which
  include every file's hash, the component's name, and its version. An unsigned
  or wrongly signed manifest is refused. Only a registry on `localhost` may skip
  this, and there's no flag to skip it elsewhere.
- **A person accepts the key.** Adding a registry shows its URL and the key's
  fingerprint and asks. Without a terminal, the key must already be in the config.
- **Its own folder.** A registry's components are written to
  `<baseDir>/<registry name>/` and nowhere else.
- **No inherited trust.** A component may depend on its own registry's
  components and on ours. Depending on a third registry is an error.
- **Versions don't change.** `bunny.lock.json` records the manifest's hash. The
  same version with another hash is refused.
- **Nothing runs.** Installing never executes code from a registry, and its npm
  dependencies are listed before they are installed.
- **Changing keys.** Several keys may be valid at once, so a new one is added
  before the old one is removed.
- **We follow the same rules.** Our registry is signed too, with its public key
  inside the CLI.

There will be no catalog of third-party registries, and no ranking. A signature
says who published the code, not that it's good. Read it before you commit it.

## Consequences

- Losing a private key means that every project must accept a new one by hand.
- Signing our registry adds a secret to the release process, held by the owner.
- `registryUrl` stays for a mirror of our registry, and will need our signature.
- Implementation starts when someone needs a second registry. Signing ours should
  come first, ideally before 1.0.

## Validation criteria

Tests that a manifest is refused when it is unsigned, signed with another key,
changed after signing, published again under the same version, writes outside its
folder, or depends on a third registry.
