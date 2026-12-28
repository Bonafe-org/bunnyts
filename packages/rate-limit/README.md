# @bunnyts/rate-limit

Token-bucket rate limiting for BunnyTS. In-memory + pluggable stores.

## Install

```bash
bunx bunny add rate-limit
```

Wires the alias `@bunnyts/rate-limit` to `src/bunny/rate-limit/` (configurable in `bunny.config.json`). See [bunnyts.bonafe.org](https://bunnyts.bonafe.org) for the full registry.

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { authRateLimit, rateLimit } from "@bunnyts/rate-limit"

export default new Bunny()
  .use(rateLimit({ limit: 100, window: "1m" }))
  .use(authRateLimit())
  .listen(3000)
```

## Docs

Full guide and API reference: **[bunnyts.bonafe.org/docs/packages/rate-limit](https://bunnyts.bonafe.org/docs/packages/rate-limit)**.

## License

MIT
