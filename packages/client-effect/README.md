# @bunnyts/client-effect

An [Effect](https://effect.website) client for BunnyTS: every call is an `Effect` typed from `typeof router`, with typed failures and no codegen.

## Install

```bash
bunx bunny add client-effect
bun add effect
```

Wires the alias `@bunnyts/client-effect` to `src/bunny/client-effect/` (configurable in `bunny.config.json`). See [bunnyts.bonafe.org](https://bunnyts.bonafe.org) for the full registry.

## Usage

```ts
import { fetchTransport, toRouteTable } from "@bunnyts/client"
import { createEffectClient } from "@bunnyts/client-effect"
import { notFound, ok, route } from "@bunnyts/core"
import { Effect } from "effect"

// On the server: the router the app registers with `new Bunny().router(router)`.
const router = {
  users: {
    get: route.get("/users/:id").handle(({ params }) => {
      if (params.id === "missing") return notFound({ code: "user_not_found", id: params.id })
      return ok({ id: params.id, name: "Ada" })
    }),
  },
}

// On the client: only `typeof router` and the route table are needed.
const api = createEffectClient<typeof router>(
  fetchTransport({ baseUrl: "https://api.example.com" }),
  toRouteTable(router),
)

const name = api.users.get({ params: { id: "u_1" } }).pipe(
  Effect.map((user) => user.name),
  Effect.catchTag("ApiError", (error) =>
    // `body` is `{ code: string; id: string }` here, from the handler's `notFound(...)`.
    error.is(404) ? Effect.succeed(`no user ${error.body.id}`) : Effect.fail(error),
  ),
  Effect.retry({ times: 2 }),
)

console.log(await Effect.runPromise(name))
```

## Docs

Full guide and API reference: **[bunnyts.bonafe.org/docs/packages/client-effect](https://bunnyts.bonafe.org/docs/packages/client-effect)**.

## License

MIT
