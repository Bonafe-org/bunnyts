# @bunnyts/flags

Feature flags on `ctx.flags` from any [OpenFeature](https://openfeature.dev) provider.

## Install

```bash
bunx bunny add flags
```

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { flags } from "@bunnyts/flags"
import { OpenFeature } from "@openfeature/server-sdk"
import { provider } from "./flags"

await OpenFeature.setProviderAndWait(provider)

export default new Bunny()
  .use(flags(OpenFeature, { context: ({ ctx }) => ({ targetingKey: ctx.auth?.current?.user.id }) }))
  .get("/search", async ({ ctx }) => {
    const beta = await ctx.flags!.boolean("new-search", false)
    return { engine: beta ? "new" : "old" }
  })
```

See the [documentation](https://bunnyts.bonafe.org/docs/packages/flags) for all options.

## License

MIT
