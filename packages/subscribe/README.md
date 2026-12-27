# @bunnyts/subscribe

`subscribe()` primitive — projects to SSE, MCP resource notifications, tRPC subscriptions.

## Install

```bash
bunx bunny add subscribe
```

Wires the alias `@bunnyts/subscribe` to `src/bunny/subscribe/` (configurable in `bunny.config.json`). See [bunnyts.bonafe.org](https://bunnyts.bonafe.org) for the full registry.

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { subscribe } from "@bunnyts/subscribe"

export default new Bunny()
  .use(
    subscribe("/events", async function* () {
      yield { data: { type: "tick", at: Date.now() } }
    }),
  )
  .listen(3000)
```

## Docs

Full guide and API reference: **[bunnyts.bonafe.org/docs/packages/subscribe](https://bunnyts.bonafe.org/docs/packages/subscribe)**.

## License

MIT
