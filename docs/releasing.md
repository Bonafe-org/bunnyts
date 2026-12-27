# Releasing

Only the project owner publishes. Pushing a `v*` tag runs
[`release.yml`](../.github/workflows/release.yml), which publishes
`create-bunny` and `@bunnyts/cli` to npm. A version on npm can't be reused, even
after it is removed.

## Before the first release

These steps need the owner's npm account.

1. **Create the `bunnyts` organization** on npm, for `@bunnyts/cli`. The package
   named `bunnyts`, without a scope, belongs to someone else, so check that the
   organization name is available.
2. **Get `create-bunny`.** On 2026-12-27 the name was free: another project
   removed its package in July 2025. Anyone can take it, and `bun create bunny`
   depends on it. `create-bunnyts` is taken.
3. **Allow the workflow to publish.** In each package's settings on npm, add a
   [trusted publisher](https://docs.npmjs.com/trusted-publishers): organization
   `Bonafe-org`, repository `bunnyts`, workflow `release.yml`, no environment,
   with `npm publish` allowed. The first publish must succeed within 2 days, or
   npm drops the setting. No token is stored in GitHub.
4. **Put the site online**, by [the hosting guide](hosting-bunny-bonafe-org.md).
   Without it, `bunny add` uses the copy inside the CLI, and links in the docs
   and in `$schema` don't open.

npm's page doesn't say whether step 3 works for a package that was never
published. If there are no settings to open, publish the first version by hand
from a clean checkout of the tag, then do step 3 for the next one:

```bash
bun install --frozen-lockfile && bun run build:snapshots
(cd packages/cli && npm publish --access public)
(cd packages/create-bunny && npm publish --access public)
```

The workflow skips a version that is already on npm.

## Every release

1. In `CHANGELOG.md`, move the entries under `[Unreleased]` to the new version.
2. Set the same version in `packages/cli` and `packages/create-bunny`. Raise the
   version of each component that changed.
3. Rehearse it. The first command tests the packed CLI in a new app, and the
   second runs the workflow without publishing:

   ```bash
   bun run release:smoke
   gh workflow run release.yml -f dry_run=true
   ```

4. When both pass and `main` is green, tag it:

   ```bash
   git tag v0.1.0 && git push origin v0.1.0
   ```

5. Wait for the `smoke` job. It installs the release from npm and starts an app.

If a release is broken, publish a fixed version and run
`npm deprecate <package>@<version> "<reason>"` on the broken one.
