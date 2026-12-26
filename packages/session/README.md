# @bunnyts/session

Signed-cookie session middleware for BunnyTS. Pluggable stores.

## Install

```bash
bunx bunny add session
```

Wires the alias `@bunnyts/session` to `src/bunny/session/` (configurable in `bunny.config.json`). See [bunny.bonafe.org](https://bunny.bonafe.org) for the full registry.

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { csrfGuard, session } from "@bunnyts/session"

export default new Bunny()
  .use(session({ secret: process.env.SESSION_SECRET! }))
  .use(csrfGuard())
  .get("/me", ({ ctx }) => ({ session: ctx.session }))
  .listen(3000)
```

## Docs

Full guide and API reference: **[bunny.bonafe.org/docs/packages/session](https://bunny.bonafe.org/docs/packages/session)**.

## License

MIT
