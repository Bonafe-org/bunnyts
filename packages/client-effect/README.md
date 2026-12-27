# @bunnyts/client-effect

An [Effect](https://effect.website) client for BunnyTS: every call is an `Effect` typed from `typeof router`, with typed failures and no codegen.

## Install

```bash
bunx bunny add client-effect
bun add effect
```

Wires the alias `@bunnyts/client-effect` to `src/bunny/client-effect/` (configurable in `bunny.config.json`). See [bunny.bonafe.org](https://bunny.bonafe.org) for the full registry.

## Usage

```ts
import { fetchTransport } from "@bunnyts/client"
import { createEffectClient } from "@bunnyts/client-effect"
import { Effect } from "effect"
import type { router } from "../server/router.ts"
import routes from "./routes.json" // written by toRouteTable(router)

const api = createEffectClient<typeof router>(fetchTransport({ baseUrl }), routes)

const name = api.users.get({ params: { id: "u_1" } }).pipe(
  Effect.map((user) => user.name),
  Effect.catchTag("ApiError", (error) =>
    error.is(404) ? Effect.succeed("nobody") : Effect.fail(error),
  ),
  Effect.retry({ times: 2 }),
)
```

## Docs

Full guide and API reference: **[bunny.bonafe.org/docs/packages/client-effect](https://bunny.bonafe.org/docs/packages/client-effect)**.

## License

MIT
