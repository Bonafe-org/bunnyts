# @bunnyts/log

Wide-event structured logger for BunnyTS — the reference plugin.

One log event per request, attached to `ctx.log`. Pluggable drains (stdout, file, Axiom, memory, BYO). Secrets redacted by default.

## Install

```bash
bunx bunny add log
```

Wires the alias `@bunnyts/log` to `src/bunny/log/` (configurable in `bunny.config.json`). See [bunnyts.bonafe.org](https://bunnyts.bonafe.org) for the full registry.

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { type LogBuilder, log } from "@bunnyts/log"

declare module "@bunnyts/core" {
  interface AppContext {
    log: LogBuilder
  }
}

export default new Bunny()
  .use(log({ service: "orders" }))
  .get("/health", ({ ctx }) => {
    ctx.log.set({ check: "health" })
    return { ok: true }
  })
  .listen(3000)
```

## Docs

Full guide and API reference: **[bunnyts.bonafe.org/docs/packages/log](https://bunnyts.bonafe.org/docs/packages/log)**.

## License

MIT
