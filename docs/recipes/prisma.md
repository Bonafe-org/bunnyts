# Recipe: Prisma

```ts
import { PrismaClient } from "@prisma/client"

export const prisma = new PrismaClient()
```

Wire it into `.decorate()`:

```ts
import { Bunny } from "@bunnyts/core"
import { prisma } from "./prisma.ts"

export default new Bunny().decorate(() => ({ prisma })).listen(3000)
```

## Query timing

`prismaLogExtension` logs a `db.query` event with the model, operation, and
duration of each query. Pass the logger as a function, because `ctx.log` is set
after `.derive()` runs:

```ts
import { Bunny } from "@bunnyts/core"
import { type LogBuilder, log } from "@bunnyts/log"
import { prismaLogExtension } from "@bunnyts/log/prisma"
import { prisma } from "./prisma.ts"

declare module "@bunnyts/core" {
  interface AppContext {
    log: LogBuilder
  }
}

export default new Bunny()
  .use(log({ service: "api" }))
  .derive(({ ctx }) => ({ prisma: prisma.$extends(prismaLogExtension(() => ctx.log)) }))
  .listen(3000)
```

## Graceful shutdown

Prisma holds connections. BunnyTS's `Symbol.asyncDispose` pattern makes
shutdown tidy:

```ts
import { Bunny } from "@bunnyts/core"

export default new Bunny().decorate(() => ({
  prisma,
  [Symbol.asyncDispose]: () => prisma.$disconnect(),
}))
```
