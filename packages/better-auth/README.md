# @bunnyts/better-auth

Serve [Better Auth](https://better-auth.com) from BunnyTS, with its typed session on `ctx.auth`.

## Install

```bash
bunx bunny add better-auth
```

## Usage

```ts
import { betterAuth, requireSession, withAuth } from "@bunnyts/better-auth"
import { Bunny } from "@bunnyts/core"
import { auth } from "./auth"

const account = new Bunny()
  .use(withAuth(auth))
  .use(requireSession())
  .get("/me", async ({ ctx }) => ({ user: (await ctx.auth.require()).user }))

export default new Bunny().use(betterAuth(auth)).use(account)
```

See the [documentation](https://bunnyts.bonafe.org/docs/packages/better-auth) for all options.

## License

MIT
