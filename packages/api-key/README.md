# @bunnyts/api-key

Constant-time API key & Bearer token authentication middleware for BunnyTS.

## Install

```bash
bunx bunny add api-key
```

## Usage

```ts
import { Bunny, ok } from "@bunnyts/core"
import { apiKey } from "@bunnyts/api-key"

export default new Bunny()
  .use(
    apiKey({
      prefix: "sk_live_",
      verify: async (key) => lookupKeyInDb(key),
      cacheTtlMs: 30_000,
    }),
  )
  .get("/v1/models", ({ ctx }) => ok({ caller: ctx.apiKey?.id }))
```

## License

MIT
