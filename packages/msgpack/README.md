# @bunnyts/msgpack

MessagePack wire format for BunnyTS — content-negotiated encode/decode.

## Install

```bash
bunx bunny add msgpack
```

Wires the alias `@bunnyts/msgpack` to `src/bunny/msgpack/` (configurable in `bunny.config.json`). See [bunny.bonafe.org](https://bunny.bonafe.org) for the full registry.

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { msgpack } from "@bunnyts/msgpack"

export default new Bunny().use(msgpack()).listen(3000)
```

## Docs

Full guide and API reference: **[bunny.bonafe.org/docs/packages/msgpack](https://bunny.bonafe.org/docs/packages/msgpack)**.

## License

MIT
