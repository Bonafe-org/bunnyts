# Support policy

What you can rely on, and how it changes. BunnyTS is at 0.x: minor releases may
break things, but never silently.

## What counts as public API

| Surface           | Covered                                                                                   | Recorded in                        |
| ----------------- | ----------------------------------------------------------------------------------------- | ---------------------------------- |
| `@bunnyts/core`   | Everything exported from the package root and `@bunnyts/core/bun`                         | [`api/core.txt`](api/core.txt)     |
| `@bunnyts/client` | Everything exported from the package root                                                 | [`api/client.txt`](api/client.txt) |
| `bunny` CLI       | Commands and flags in `--help`, exit codes, and fields of `--json` output                 | [`api/cli.txt`](api/cli.txt)       |
| Route graph       | `bunny routes --json`, by the JSON Schema at `/schema/routes.json`. New fields may appear | `packages/cli/src/route-graph.ts`  |
| Project files     | Keys of `bunny.config.json` and `bunny.lock.json`                                         | [`api/cli.txt`](api/cli.txt)       |
| Registry JSON     | The shapes in `packages/cli/src/registry/types.ts`                                        | That file                          |
| Other components  | Everything exported from the package root. Not recorded yet, so changes rely on review    | `CHANGELOG.md`                     |

Not covered: human-readable CLI output, anything marked `@internal`, files
imported by path, and generated code, which is regenerated and not edited.

`tools/__tests__/api-surface.test.ts` fails when the code and the recorded API
disagree. `bun run api:update` rewrites the record and lists what was changed
or removed.

## Versions

- **0.x, today:** a breaking change raises the minor version and is marked
  `(BREAKING)` in `CHANGELOG.md` with what to do about it.
- **From 1.0:** a breaking change raises the major version.
- Each component has its own version. `@bunnyts/cli` and `create-bunnyts` are
  released together.
- Components are copied into your repository, so an update never reaches your
  app until you run `bunny update`.

## Deprecation

A deprecated export or flag keeps working for at least one minor release (one
major release from 1.0). It is marked `@deprecated` with its replacement, and
listed in `CHANGELOG.md`. A security fix may skip this.

## Platforms

| Platform                | Level                                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Linux x64, Windows x64  | Supported: the full test suite runs on every pull request                                                          |
| macOS                   | Expected to work. Only the `desktop` template has passed in CI, on Apple silicon; the test suite doesn't run there |
| Other runtimes than Bun | Not supported                                                                                                      |

| Tool       | Version                                                                       |
| ---------- | ----------------------------------------------------------------------------- |
| Bun        | 1.5.0 or later. CI tests 1.5.0. Raising the minimum is a breaking change      |
| TypeScript | The type checker in Bun (`bun check`). Editors use the workspace's TypeScript |

## Security fixes

Released for the latest minor version only. See [`SECURITY.md`](../SECURITY.md).
