# @bunnyts/auth

The session on `ctx.auth` and the guard for private routes, shared by BunnyTS's auth providers.

## Install

```bash
bunx bunny add auth
```

## Usage

```ts
import { authContext, requireSession } from "@bunnyts/auth"
import { Bunny } from "@bunnyts/core"

const sessions = {}

const auth = authContext<{ userId: string }>({
  key: sessions,
  lookup: async (req) => findSession(req.headers.get("cookie")), // null when signed out
})

export default new Bunny()
  .use(auth)
  .use(requireSession())
  .get("/me", async ({ ctx }) => ({ id: (await ctx.auth.require()).userId }))
```

See the [documentation](https://bunnyts.bonafe.org/docs/packages/auth) for all options.

## License

MIT
