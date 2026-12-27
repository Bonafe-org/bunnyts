# @bunnyts/clerk

Verify [Clerk](https://clerk.com) sessions, with the user and organization on `ctx.auth`.

## Install

```bash
bunx bunny add clerk
```

## Usage

```ts
import { createClerkClient } from "@clerk/backend"
import { clerk, requireSession } from "@bunnyts/clerk"
import { Bunny } from "@bunnyts/core"

const client = createClerkClient({
  secretKey: process.env.CLERK_SECRET_KEY!,
  publishableKey: process.env.CLERK_PUBLISHABLE_KEY!,
})

export default new Bunny()
  .use(clerk(client, { authorizedParties: ["https://example.com"] }))
  .use(requireSession())
  .get("/me", async ({ ctx }) => {
    const { userId, orgId } = await ctx.auth.require()
    return { userId, orgId }
  })
```

See the [documentation](https://bunnyts.bonafe.org/docs/packages/clerk) for all options.

## License

MIT
