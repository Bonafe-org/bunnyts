# @bunnyts/trpc

tRPC bridge: call a tRPC router from BunnyTS, or convert its procedures into BunnyTS routes.

## Install

```bash
bunx bunny add trpc
```

Wires the alias `@bunnyts/trpc` to `src/bunny/trpc/` (configurable in `bunny.config.json`). See [bunnyts.bonafe.org](https://bunnyts.bonafe.org) for the full registry.

## Usage

Call a tRPC router's procedures over plain JSON:

```ts
import { Bunny } from "@bunnyts/core"
import { trpcHandler } from "@bunnyts/trpc"
import { appRouter } from "./trpc/router.ts"

export default new Bunny().post("/trpc/:proc", trpcHandler(appRouter)).listen(3000)
```

`POST /trpc/users.list` takes `{ "input": … }` and returns `{ "result": { "data": … } }`.

Or turn each procedure into its own BunnyTS route:

```ts
import { Bunny } from "@bunnyts/core"
import { trpcToBunny } from "@bunnyts/trpc"
import { appRouter } from "./trpc/router.ts"

export default new Bunny().use(trpcToBunny(appRouter, { prefix: "/rpc" })).listen(3000)
```

These endpoints don't speak the tRPC client protocol. To keep existing tRPC clients working, see the [tRPC recipe](https://github.com/Bonafe-org/bunnyts/blob/main/docs/recipes/trpc-bridge.md).

## Docs

Full guide and API reference: **[bunnyts.bonafe.org/docs/packages/trpc](https://bunnyts.bonafe.org/docs/packages/trpc)**.

## License

MIT
