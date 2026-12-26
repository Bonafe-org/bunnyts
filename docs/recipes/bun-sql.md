# Recipe: bun:sql

Bun's native SQL driver talks to Postgres, MySQL, and SQLite without extra
dependencies.

```ts
import { SQL } from "bun"

export const sql = new SQL(process.env.DATABASE_URL!)
```

Decorate the app:

```ts
import { Bunny, notFound, ok } from "@bunnyts/core"
import { sql } from "./sql.ts"

export default new Bunny()
  .decorate(() => ({ sql }))
  .get("/users/:id", async ({ ctx, params }) => {
    const rows = await ctx.sql`SELECT id, email FROM users WHERE id = ${params.id}`
    return rows.length === 0 ? notFound({ code: "not_found" }) : ok(rows[0])
  })
  .listen(3000)
```

## Query timing

`wrapBunSql` logs a `db.query` event with the duration of each query and the
request ID it belongs to. Pass the logger as a function, because `ctx.log` is set
after `.derive()` runs:

```ts
import { Bunny, ok } from "@bunnyts/core"
import { type LogBuilder, log } from "@bunnyts/log"
import { wrapBunSql } from "@bunnyts/log/bun-sql"
import { sql } from "./sql.ts"

declare module "@bunnyts/core" {
  interface AppContext {
    log: LogBuilder
  }
}

export default new Bunny()
  .use(log({ service: "api" }))
  .derive(({ ctx }) => ({ db: wrapBunSql(sql, () => ctx.log) }))
  .get("/users", async ({ ctx }) => ok(await ctx.db`SELECT id, email FROM users`))
  .listen(3000)
```

## Connection lifecycle

```ts
new Bunny().decorate(() => ({
  sql,
  [Symbol.asyncDispose]: () => sql.close(),
}))
```

`Symbol.asyncDispose` is awaited when the app stops (SIGTERM, test
teardown, or explicit `app.close()`).
