# Recipe: Session-based auth

`@bunnyts/session` keeps sessions on the server and gives the browser a signed
id in a cookie, with CSRF double-submit protection. Works for any classical web app.

## Setup

```ts
import { Bunny } from "@bunnyts/core"
import { csrfGuard, session } from "@bunnyts/session"
import { sqliteSessions } from "@bunnyts/session/sqlite"

const sessions = sqliteSessions({ path: "sessions.db" })

export default new Bunny()
  .use(session({ store: sessions, secret: process.env.SESSION_SECRET! }))
  .use(csrfGuard())
  .listen(3000)
```

`SESSION_SECRET` must be ≥32 bytes; the session middleware rejects
shorter secrets at boot.

## Login

```ts
import { Bunny, ok, unauthorized } from "@bunnyts/core"
import * as v from "valibot"

const LoginSchema = v.object({
  email: v.pipe(v.string(), v.email()),
  password: v.string(),
})

export default new Bunny()
  .post(
    "/auth/login",
    { body: LoginSchema, meta: { authEndpoint: true } },
    async ({ body, ctx }) => {
      const user = await verifyPassword(body.email, body.password)
      if (!user) return unauthorized({ code: "invalid_credentials" })
      ctx.session!.regenerate()
      ctx.session!.set("userId", user.id)
      return ok({ id: user.id })
    },
  )
  .listen(3000)
```

## Logout

```ts
.post("/auth/logout", async ({ ctx }) => {
  ctx.session!.destroy()
  return new Response(null, { status: 204 })
})
```

## CSRF

`csrfGuard` only enforces the double-submit check on **established**
sessions. Your login route works without a token; subsequent mutating
requests must include `X-CSRF-Token` matching the `csrf` cookie. The
cookie is issued automatically the first time a session exists.

## Rate-limit auth routes

Add `@bunnyts/rate-limit`'s `authRateLimit` and mark any route
with `meta.authEndpoint: true`:

```ts
import { authRateLimit } from "@bunnyts/rate-limit"

new Bunny().use(authRateLimit({ limit: 5, window: "1m" }))
```
