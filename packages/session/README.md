# @bunnyts/session

Signed-cookie session middleware for BunnyTS. Pluggable stores.

## Install

```bash
bunx bunny add session
```

Wires the alias `@bunnyts/session` to `src/bunny/session/` (configurable in `bunny.config.json`). See [bunnyts.bonafe.org](https://bunnyts.bonafe.org) for the full registry.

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

Full guide and API reference: **[bunnyts.bonafe.org/docs/packages/session](https://bunnyts.bonafe.org/docs/packages/session)**.

## License

MIT
