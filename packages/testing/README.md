# @bunnyts/testing

Testing helpers for BunnyTS apps — `call`, matchers, memory stores, fuzz.

## Install

```bash
bunx bunny add testing
```

Wires the alias `@bunnyts/testing` to `src/bunny/testing/` (configurable in `bunny.config.json`). See [bunny.bonafe.org](https://bunny.bonafe.org) for the full registry.

## Usage

```ts
import { Bunny, ok } from "@bunnyts/core"
import { assertResponse, call } from "@bunnyts/testing"

const app = new Bunny().get("/", () => ok({ hello: "world" }))

const res = await call(app, "GET", "/")
await assertResponse(res).hasStatus(200).hasJson({ hello: "world" })
```

`call` accepts both `Bunny` instances and built `BunnyApp` values, so the same helper works for unit and integration tests.

## Docs

Full guide and API reference: **[bunny.bonafe.org/docs/packages/testing](https://bunny.bonafe.org/docs/packages/testing)**.

## License

MIT
