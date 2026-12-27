# @bunnyts/compress

Content-negotiated gzip/brotli compression plugin for BunnyTS.

## Install

```bash
bunx bunny add compress
```

Wires the alias `@bunnyts/compress` to `src/bunny/compress/` (configurable in `bunny.config.json`). See [bunnyts.bonafe.org](https://bunnyts.bonafe.org) for the full registry.

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { compress } from "@bunnyts/compress"

export default new Bunny().use(compress()).listen(3000)
```

## Docs

Full guide and API reference: **[bunnyts.bonafe.org/docs/packages/compress](https://bunnyts.bonafe.org/docs/packages/compress)**.

## License

MIT
