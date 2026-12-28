# @bunnyts/sentry

Reports unexpected errors to [Sentry](https://sentry.io), named after the route.

## Install

```bash
bunx bunny add sentry
```

## Usage

```ts
import "./instrument"
import { Bunny } from "@bunnyts/core"
import { sentry } from "@bunnyts/sentry"
import * as Sentry from "@sentry/bun"

export default new Bunny()
  .use(sentry(Sentry, { user: ({ ctx }) => ctx.auth?.current && { id: ctx.auth.current.user.id } }))
  .get("/", () => ({ ok: true }))
```

See the [documentation](https://bunnyts.bonafe.org/docs/packages/sentry) for all options.

## License

MIT
