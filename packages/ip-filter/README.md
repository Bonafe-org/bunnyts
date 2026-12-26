# @bunnyts/ip-filter

Pre-compiled IPv4 & IPv6 CIDR allowlist and denylist middleware and plugin for BunnyTS.

## Install

```bash
bunx bunny add ip-filter
```

## Usage

```ts
import { Bunny, ok } from "@bunnyts/core"
import { ipFilterPlugin } from "@bunnyts/ip-filter"

export default new Bunny()
  .use(
    ipFilterPlugin({
      allow: ["127.0.0.1", "10.0.0.0/8", "::1", "2001:db8::/32"],
      trustedProxies: 1,
    }),
  )
  .get("/internal", () => ok({ ok: true }))
```

## License

MIT
