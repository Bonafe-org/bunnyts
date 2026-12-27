# @bunnyts/posthog

[PostHog](https://posthog.com) events and error tracking, tied to the signed-in user.

## Install

```bash
bunx bunny add posthog
```

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { posthog } from "@bunnyts/posthog"
import { PostHog } from "posthog-node"

const client = new PostHog(process.env.POSTHOG_API_KEY!, { host: process.env.POSTHOG_HOST })

export default new Bunny()
  .use(posthog(client, { distinctId: ({ ctx }) => ctx.auth?.current?.user.id }))
  .post("/projects", ({ ctx }) => {
    ctx.posthog?.capture("project created", { plan: "pro" })
    return { ok: true }
  })
```

See the [documentation](https://bunnyts.bonafe.org/docs/packages/posthog) for all options.

## License

MIT
