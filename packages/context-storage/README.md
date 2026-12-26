# @bunnyts/context-storage

`AsyncLocalStorage`-backed request context propagation and UUIDv7 `X-Request-Id` middleware for BunnyTS.

## Install

```bash
bunx bunny add context-storage
```

## Usage

```ts
import { Bunny, ok } from "@bunnyts/core"
import { contextStorage, getContext, getRequestId } from "@bunnyts/context-storage"

async function auditAction(action: string) {
  // Access request context anywhere in the async call stack without prop-drilling.
  const requestId = getRequestId()
  const ctx = getContext()
  return { action, requestId, hasCtx: Boolean(ctx) }
}

export default new Bunny()
  .use(contextStorage())
  .get("/audit", async () => ok(await auditAction("view")))
```

## License

MIT
