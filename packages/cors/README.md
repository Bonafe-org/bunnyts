# @bunnyts/cors

Minimal, strict CORS middleware for BunnyTS.

## Install

```bash
bunx bunny add cors
```

Wires the alias `@bunnyts/cors` to `src/bunny/cors/` (configurable in `bunny.config.json`). See [bunnyts.bonafe.org](https://bunnyts.bonafe.org) for the full registry.

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { cors } from "@bunnyts/cors"

export default new Bunny()
  .use(cors({ origin: ["https://example.com"] }))
  .get("/", () => ({ hello: "world" }))
  .listen(3000)
```

## Docs

Full guide and API reference: **[bunnyts.bonafe.org/docs/packages/cors](https://bunnyts.bonafe.org/docs/packages/cors)**.

## License

MIT
