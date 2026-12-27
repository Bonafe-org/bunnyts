# @bunnyts/client

Typed RPC client + codegen for BunnyTS apps. Optional TanStack Query bindings at `@bunnyts/client/tanstack-query`.

## Install

```bash
bunx bunny add client
```

Wires the alias `@bunnyts/client` to `src/bunny/client/` (configurable in `bunny.config.json`). See [bunnyts.bonafe.org](https://bunnyts.bonafe.org) for the full registry.

## Usage

Runtime client:

```ts
import { createClient, fetchTransport } from "@bunnyts/client"

const c = createClient(fetchTransport({ baseUrl: "https://api.example.com" }))

const res = await c.call({ method: "GET", path: "/users/:id", params: { id: "abc" } })
```

Type-safe client inferred from the router, with no codegen:

```ts
import { createTypedClient, fetchTransport } from "@bunnyts/client"
import type { router } from "../server/router.ts"
import routes from "./routes.json" // written by toRouteTable(router)

const api = createTypedClient<typeof router>(fetchTransport({ baseUrl }), routes)
const user = await api.users.get({ params: { id: "abc" } }) // typed from the handler
```

Type-safe client via codegen:

```bash
bun x bunny client ./src/generated
```

```ts
import { api } from "./generated/client.js"
const me = await api.users.get<User>({ params: { id: "abc" } })
```

## Docs

Full guide and API reference: **[bunnyts.bonafe.org/docs/packages/client](https://bunnyts.bonafe.org/docs/packages/client)**.

## License

MIT
