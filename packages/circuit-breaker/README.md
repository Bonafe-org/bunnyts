# @bunnyts/circuit-breaker

Zero-allocation 3-state (`closed` → `open` → `half-open`) circuit breaker middleware and standalone executor for BunnyTS.

## Install

```bash
bunx bunny add circuit-breaker
```

## Usage

```ts
import { Bunny, ok } from "@bunnyts/core"
import { circuitBreaker } from "@bunnyts/circuit-breaker"

export default new Bunny()
  .use(
    circuitBreaker({
      failureThreshold: 5,
      resetTimeoutMs: 30_000,
    }),
  )
  .get("/upstream", async () => ok(await fetchUpstream()))
```

## License

MIT
