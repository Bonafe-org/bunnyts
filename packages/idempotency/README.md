# @bunnyts/idempotency

`Idempotency-Key` middleware — one-shot result caching for mutating requests.

## Install

```bash
bunx bunny add idempotency
```

Wires the alias `@bunnyts/idempotency` to `src/bunny/idempotency/` (configurable in `bunny.config.json`). See [bunny.bonafe.org](https://bunny.bonafe.org) for the full registry.

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { idempotency } from "@bunnyts/idempotency"

export default new Bunny().use(idempotency()).listen(3000)
```

## Docs

Full guide and API reference: **[bunny.bonafe.org/docs/packages/idempotency](https://bunny.bonafe.org/docs/packages/idempotency)**.

## License

MIT
