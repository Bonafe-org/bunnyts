# @bunnyts/webhook

Zero-dependency HMAC webhook signature verification middleware for BunnyTS with built-in presets for **Stripe**, **GitHub**, **Slack**, **Standard Webhooks (Svix)**, and custom HMAC providers.

## Install

```bash
bunx bunny add webhook
```

## Usage

```ts
import { Bunny, ok } from "@bunnyts/core"
import { webhook } from "@bunnyts/webhook"

export default new Bunny()
  .use(
    webhook({
      path: "/webhooks/stripe",
      provider: "stripe",
      secret: process.env.STRIPE_WEBHOOK_SECRET!,
      toleranceSec: 300,
    }),
  )
  .post("/webhooks/stripe", ({ ctx }) => {
    const event = ctx.webhook?.json<{ type: string }>()
    return ok({ received: event?.type })
  })
```

## License

MIT
