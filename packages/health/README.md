# @bunnyts/health

Kubernetes-grade `/healthz`, `/livez`, and `/readyz` probe plugin for BunnyTS with parallel dependency checks, per-check timeouts, probe-flood caching, and zero-downtime drain mode.

## Install

```bash
bunx bunny add health
```

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { health } from "@bunnyts/health"

export default new Bunny().use(
  health({
    cacheMs: 2_000,
    timeoutMs: 3_000,
    checks: {
      postgres: async () => {
        await db`SELECT 1`
      },
      redis: async () => {
        await redis.ping()
      },
    },
  }),
)
```

## License

MIT
