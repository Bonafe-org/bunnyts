# @bunnyts/cron

Zero-dependency cron job scheduler and plugin for BunnyTS with pre-compiled bitmask schedule matching, overlap protection, timezone support, and manual triggering.

## Install

```bash
bunx bunny add cron
```

## Usage

```ts
import { Bunny, ok } from "@bunnyts/core"
import { cron } from "@bunnyts/cron"

export default new Bunny()
  .use(
    cron([
      {
        name: "cleanup-sessions",
        schedule: "*/15 * * * *",
        timezone: "UTC",
        run: async () => {
          await pruneExpiredSessions()
        },
      },
      {
        name: "heartbeat",
        schedule: "@every 30s",
        run: () => console.log("alive"),
      },
    ]),
  )
  .get("/jobs", ({ ctx }) => ok({ jobs: ctx.cron?.status() }))
```

## License

MIT
