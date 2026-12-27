# @bunnyts/cache

SWR + ETag + stampede protection for BunnyTS routes.

## Install

```bash
bunx bunny add cache
```

Wires the alias `@bunnyts/cache` to `src/bunny/cache/` (configurable in `bunny.config.json`). See [bunnyts.bonafe.org](https://bunnyts.bonafe.org) for the full registry.

## Usage

```ts
import { Bunny, ok } from "@bunnyts/core"
import { cache } from "@bunnyts/cache"

export default new Bunny()
  .use(cache({ maxAge: 60 }))
  .get("/feed", async () => ok(await loadFeed()))
  .listen(3000)
```

## Docs

Full guide and API reference: **[bunnyts.bonafe.org/docs/packages/cache](https://bunnyts.bonafe.org/docs/packages/cache)**.

## License

MIT
