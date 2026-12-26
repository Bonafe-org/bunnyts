# @bunnyts/timing

High-precision `Server-Timing` header plugin & middleware for BunnyTS powered by `Bun.nanoseconds()`.

## Install

```bash
bunx bunny add timing
```

## Usage

```ts
import { Bunny, ok } from "@bunnyts/core"
import { timing } from "@bunnyts/timing"

export default new Bunny().use(timing({ crossOrigin: true })).get("/users", async ({ ctx }) => {
  const users = await ctx.timing?.measure("db", () => queryUsers(), "Postgres query")
  return ok({ users })
})
```

Inspect spans natively in Chrome, Safari, and Firefox DevTools under the Network → Timing tab.

## License

MIT
