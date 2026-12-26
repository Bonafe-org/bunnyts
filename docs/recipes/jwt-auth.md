# Recipe: JWT auth

Use `@bunnyts/auth-jwt` for bearer-token APIs. HS256 or RS256.

## Setup

```ts
import { Bunny, ok } from "@bunnyts/core"
import { authJwt } from "@bunnyts/auth-jwt"

export default new Bunny()
  .use(authJwt({ secret: process.env.JWT_SECRET! }))
  .get("/me", ({ ctx }) => ok({ user: ctx.user }))
  .listen(3000)
```

`authJwt()` protects the routes registered after it. Put public routes, such
as login, before it.

To protect every route whatever the order, use the plugin and open individual
routes with `meta: { auth: false }`:

```ts
import { Bunny, ok } from "@bunnyts/core"
import { authJwtPlugin } from "@bunnyts/auth-jwt"

export default new Bunny()
  .use(authJwtPlugin({ secret: process.env.JWT_SECRET! }))
  .post("/login", { meta: { auth: false } }, () => ok({ token: "..." }))
  .get("/me", ({ ctx }) => ok({ user: ctx.user }))
  .listen(3000)
```

Static text routes such as `.get("/health", "ok")` run no code, so they stay
public either way.

## Protect one section

```ts
import { Bunny, ok } from "@bunnyts/core"
import { authJwt } from "@bunnyts/auth-jwt"

export default new Bunny()
  .get("/", () => ok({ public: true }))
  .use(
    "/private",
    new Bunny()
      .use(authJwt({ secret: process.env.JWT_SECRET! }))
      .get("/", ({ ctx }) => ok({ user: ctx.user })),
  )
  .listen(3000)
```

## Issuing tokens in tests

`@bunnyts/testing/auth` signs real tokens, so tests run the production verify path:

```ts
import { bearerAsUser } from "@bunnyts/testing/auth"
import app from "../src/app.ts"

const res = await app.fetch(
  new Request("http://localhost/me", {
    headers: bearerAsUser({ secret: process.env.JWT_SECRET!, id: "u1" }),
  }),
)
```

## Secret enforcement

Secrets shorter than 32 bytes are rejected at boot. Tests can pass
`allowShortSecret: true` to use fixtures without tripping the guard.
