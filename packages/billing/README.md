# @bunnyts/billing

Checkout and customer portal routes, shared by BunnyTS's billing providers.

## Install

```bash
bunx bunny add billing
```

## Usage

```ts
import { billing } from "@bunnyts/billing"
import { Bunny } from "@bunnyts/core"

export default new Bunny().use(
  billing(
    {
      checkout: async (priceId: string, customer) => createCheckout(priceId, customer?.id),
      portal: async (customer) => findPortalUrl(customer.id), // null without an account
    },
    {
      products: { pro: "price_1" },
      customer: async ({ ctx }) => {
        const session = await ctx.auth.session()
        return session && { id: session.user.id, email: session.user.email }
      },
    },
  ),
)
```

See the [documentation](https://bunnyts.bonafe.org/docs/packages/billing) for all options.

## License

MIT
