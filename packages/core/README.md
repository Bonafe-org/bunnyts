# @bunnyts/core

BunnyTS core — the only hard dependency across the BunnyTS ecosystem. Zero runtime dependencies. Bun-native.

## Install

```bash
bunx bunny add core
```

Wires `@bunnyts/core` to `src/bunny/core/`. See [bunny.bonafe.org](https://bunny.bonafe.org) for the full registry.

## Usage

```ts
import { Bunny, ok } from "@bunnyts/core"

export default new Bunny().get("/", () => ok({ hello: "world" })).listen(3000)
```

## Docs

Full guide and API reference: **[bunny.bonafe.org/docs/packages/core](https://bunny.bonafe.org/docs/packages/core)**.

## License

MIT
