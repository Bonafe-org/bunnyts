# @bunnyts/effect

Opt-in [Effect v4](https://effect.website) plugin for BunnyTS — direct `function*` handlers, zero-generic `effectProvide`, bottom-up service (`R`) & error (`E`) inference, auto-typed `.catchTags()`, Effect `Schema` OpenAPI 3.1/3.2 projection, streaming/SSE, and abort-driven fiber interruption.

## Install

```bash
bunx bunny add effect
bun add effect
```

Wires `@bunnyts/effect` to `src/bunny/effect/`. See [bunnyts.bonafe.org](https://bunnyts.bonafe.org) for the full registry.

## Usage

```ts
import { ok } from "@bunnyts/core"
import { bunnyEffect } from "@bunnyts/effect"

export default bunnyEffect()
  .get("/health", "OK")
  .get("/users/:id", function* ({ params }) {
    const repo = yield* UserRepo
    return ok(yield* repo.findById(params.id))
  })
  .catchTags({
    UserNotFound: (e) => ({ status: 404, code: "user_not_found", message: `Missing ${e.id}` }),
  })
  .provide(UserRepo.layer)
```

See [`apps/examples/effect`](../../apps/examples/effect) for a complete runnable app.

## Docs

Full guide and API reference: **[bunnyts.bonafe.org/docs/packages/effect](https://bunnyts.bonafe.org/docs/packages/effect)**.

## License

MIT
