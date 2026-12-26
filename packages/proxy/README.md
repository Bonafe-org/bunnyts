# @bunnyts/proxy

Zero-buffering streaming HTTP reverse proxy and API gateway plugin for BunnyTS powered by Bun's native `fetch()`.

## Install

```bash
bunx bunny add proxy
```

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { proxy } from "@bunnyts/proxy"

export default new Bunny().use(
  proxy({
    prefix: "/api/billing",
    target: "https://billing.internal:8080",
    stripPrefix: true,
    timeoutMs: 10_000,
  }),
)
```

## License

MIT
