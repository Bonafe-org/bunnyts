# Recipe: tRPC bridge

Move a tRPC app to BunnyTS without breaking the clients you already have.

## Keep existing tRPC clients working

tRPC clients use tRPC's own protocol, so let tRPC's fetch adapter answer them:

```ts
import { Bunny } from "@bunnyts/core"
import { fetchRequestHandler } from "@trpc/server/adapters/fetch"
import { appRouter } from "./trpc/router.ts"

const trpc = (req: Request, ctx: object) =>
  fetchRequestHandler({ endpoint: "/trpc", router: appRouter, req, createContext: () => ctx })

export default new Bunny()
  .get("/trpc/*", ({ req, ctx }) => trpc(req, ctx))
  .post("/trpc/*", ({ req, body, ctx }) =>
    // BunnyTS has already read the body, so pass tRPC a fresh request.
    trpc(
      new Request(req.url, {
        method: "POST",
        headers: req.headers,
        body: JSON.stringify(body),
      }),
      ctx,
    ),
  )
  .listen(3000)
```

This covers queries, mutations, and batching.

## Call procedures as plain JSON

For callers that don't use a tRPC client, `trpcHandler` serves every procedure
from one route:

```ts
import { Bunny } from "@bunnyts/core"
import { trpcHandler } from "@bunnyts/trpc"
import { appRouter } from "./trpc/router.ts"

export default new Bunny().post("/trpc/:proc", trpcHandler(appRouter)).listen(3000)
```

`POST /trpc/users.list` takes `{ "input": … }` and returns
`{ "result": { "data": … } }`. Errors use the HTTP status for their tRPC code,
such as `400` for `BAD_REQUEST`.

`trpcToBunny` creates a separate BunnyTS route for each procedure instead, so they
show up in the route list:

```ts
new Bunny().use(trpcToBunny(appRouter, { prefix: "/rpc" }))
```

## Migration path

1. Forward `/trpc/*` to tRPC's adapter so today's clients keep working.
2. Move procedures to BunnyTS routes one at a time.
3. Switch callers to the new endpoints at your own pace, then remove the
   forwarding routes.
