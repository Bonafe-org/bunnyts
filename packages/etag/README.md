# @bunnyts/etag

Ultra-fast `xxHash3` ETag generation and RFC 9110 `If-None-Match` → `304 Not Modified` middleware for BunnyTS.

## Install

```bash
bunx bunny add etag
```

## Usage

```ts
import { Bunny, ok } from "@bunnyts/core"
import { etag } from "@bunnyts/etag"

export default new Bunny()
  .use(etag())
  .get("/config", () => ok({ version: 1, features: ["ai", "mcp"] }))
```

Use `@bunnyts/etag` when you want bandwidth savings (`304 Not Modified`) without server-side response caching (`@bunnyts/cache`).

## License

MIT
