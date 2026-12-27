# @bunnyts/lint

Rules for `bun lint` that catch unsafe patterns in BunnyTS apps. No dependencies, and nothing runs in your server.

## Install

```bash
bunx bunny add lint
```

## Use

`bunny init` sets this up. In an existing app, load the plugin from `bunfig.toml` and turn on each rule by name:

```toml
[lint]
plugins = ["./src/bunny/lint/index.ts"]
ignorePatterns = ["src/bunny"]

[lint.rules]
"bunny/client-ip" = "error"
"bunny/no-error-leak" = "error"
"bunny/no-secret-fallback" = "error"
"bunny/preserve-set-cookie" = "error"
"bunny/timing-safe-secret" = "error"
```

Then run `bun lint`, or `bunny check` to run it with the other gates. The rules also show up in an editor that runs `bun lint`.

## Rules

| Rule                        | Reports                                                                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `bunny/client-ip`           | Reading `X-Forwarded-For` and similar headers, which a client can set to anything. Use `clientIp()`.          |
| `bunny/import-boundaries`   | An import that crosses the folder boundaries you describe in `bunfig.toml`. Off until you do.                 |
| `bunny/no-error-leak`       | Sending the message or stack of a caught error in a response. An error narrowed to your own class is allowed. |
| `bunny/no-secret-fallback`  | `process.env.SESSION_SECRET ?? "dev"`, which runs with a public secret when the variable is missing.          |
| `bunny/preserve-set-cookie` | Copying headers with `set()`, which keeps only the last `Set-Cookie`.                                         |
| `bunny/timing-safe-secret`  | Comparing a secret with `===`. Use `timingSafeEqualStr()`.                                                    |

## Limits

- The rules go by names and shapes in one file. They don't follow a value through variables or other files, so a clean run is not proof that an app is safe.
- `timing-safe-secret` skips a variable called just `token`, which is as often a parser token as a secret.
- None of them has an automatic fix, because each fix changes what the code does.

Turn a rule off for one line with `// eslint-disable-next-line bunny/client-ip`.

## License

MIT
