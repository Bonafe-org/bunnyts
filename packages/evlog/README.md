# @bunnyts/evlog

Native [evlog](https://www.evlog.dev) wide-event observability for BunnyTS.

## Install

```bash
bunny add evlog
```

## Usage

Pass `evlog.config.ts` directly — no `initLogger()`, `toLoggerConfig()`, `toMiddlewareOptions()`, or context generic boilerplate:

```ts
import { bunny } from "@bunnyts/core"
import { evlog, useLogger } from "@bunnyts/evlog"
import config from "./evlog.config"

function loadOrder(id: string) {
  useLogger().set({ order: { id, status: "paid" } })
  return { id, status: "paid" }
}

export default bunny()
  .use(evlog(config))
  .get("/orders/:id", ({ params, ctx }) => {
    ctx.log.set({ actor: { role: "member" } })
    return loadOrder(params.id)
  })
```

Or configure inline without a config file:

```ts
import { bunny } from "@bunnyts/core"
import { evlog } from "@bunnyts/evlog"
import { createAxiomDrain } from "evlog/axiom"

export default bunny()
  .use(evlog({ service: "orders-api", drain: createAxiomDrain() }))
  .get("/health", "ok")
```
