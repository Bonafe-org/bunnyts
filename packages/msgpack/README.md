# @bunnyts/msgpack

MessagePack wire format for BunnyTS — content-negotiated encode/decode.

## Install

```bash
bunx bunny add msgpack
```

Wires the alias `@bunnyts/msgpack` to `src/bunny/msgpack/` (configurable in `bunny.config.json`). See [bunnyts.bonafe.org](https://bunnyts.bonafe.org) for the full registry.

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { msgpack } from "@bunnyts/msgpack"

export default new Bunny().use(msgpack()).listen(3000)
```

## Docs

Full guide and API reference: **[bunnyts.bonafe.org/docs/packages/msgpack](https://bunnyts.bonafe.org/docs/packages/msgpack)**.

## License

MIT
