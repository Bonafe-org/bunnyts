# @bunnyts/cli

BunnyTS CLI — dev server, OpenAPI export, contract tests, security scan, benchmarks.

## Install

```bash
bun add -d @bunnyts/cli
```

## Usage

```bash
bun x bunny dev                 # hot-reload dev server
bun x bunny routes              # print the route table
bun x bunny test                # run .example() contracts
bun x bunny test --fuzz --types # fuzz schemas + type-level assertions
bun x bunny security --check    # static security audit
bun x bunny openapi --out openapi.json
bun x bunny bench --tests
```

`bunny dev` and every introspection command set `BUNNY_SKIP_LISTEN=1` before importing your app, so the same `app.ts` works as both server entrypoint and CLI input.

## Docs

Full guide and API reference: **[bunnyts.bonafe.org/docs/packages/cli](https://bunnyts.bonafe.org/docs/packages/cli)**.

## License

MIT
