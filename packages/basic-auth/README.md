# @bunnyts/basic-auth

Constant-time HTTP Basic Authentication middleware for BunnyTS.

## Install

```bash
bunx bunny add basic-auth
```

## Usage

```ts
import { Bunny, ok } from "@bunnyts/core"
import { basicAuth } from "@bunnyts/basic-auth"

export default new Bunny()
  .use(
    basicAuth({
      username: "admin",
      password: process.env.ADMIN_PASSWORD!,
      realm: "Internal Metrics",
    }),
  )
  .get("/metrics", ({ ctx }) => ok({ viewer: ctx.basicUser }))
```

## License

MIT
