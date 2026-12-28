# Releasing

Only the project owner publishes. Pushing a `v*` tag runs
[`release.yml`](../.github/workflows/release.yml), which publishes
`create-bunnyts`, `@bunnyts/cli`, and `create-bunny` to npm. `create-bunny` only
runs `create-bunnyts`, so that `bun create bunny` works too. A version on npm can't be reused, even
after it is removed.

## Before the first release

These steps need the owner's npm account.

1. **Create the `bunnyts` organization** on npm, for `@bunnyts/cli`. The owner
   already has the packages `bunnyts` and `create-bunnyts`, both at 0.0.0, but
   owning a package doesn't reserve the `@bunnyts` scope.
2. **Allow the workflow to publish.** In each package's settings on npm, add a
   [trusted publisher](https://docs.npmjs.com/trusted-publishers): organization
   `Bonafe-org`, repository `bunnyts`, workflow `release.yml`, no environment,
   with `npm publish` allowed. The first publish must succeed within 2 days, or
   npm drops the setting. No token is stored in GitHub.
3. **Put the site online**, by [the hosting guide](hosting-bunnyts-bonafe-org.md).
   Without it, `bunny add` uses the copy inside the CLI, and links in the docs
   and in `$schema` don't open.

npm's page doesn't say whether step 2 works for a package that was never
published, which is the case of `@bunnyts/cli` and `create-bunny`. If they have
no settings to open, publish their first version by hand from a clean checkout,
before pushing the tag, then do step 2 for the next one:

```bash
bun install --frozen-lockfile && bun run build:snapshots
(cd packages/cli && npm publish --access public)
(cd packages/create-bunny && npm publish --access public)
```

The workflow skips a version that is already on npm, so the tag then publishes
only `create-bunnyts`. `bun create bunny` fails until that is done.

## Every release

1. In `CHANGELOG.md`, move the entries under `[Unreleased]` to the new version.
2. Set the same version in `packages/cli`, `packages/create-bunnyts`, and
   `packages/create-bunny`, and in the `VERSION` of the last two. Raise the version
   of each component that changed.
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
