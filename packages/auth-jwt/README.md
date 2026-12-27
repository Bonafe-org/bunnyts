# @bunnyts/auth-jwt

JWT auth plugin for BunnyTS — bearer-token verification with a shared secret, a public key, or a JWKS endpoint, and typed `ctx.user`.

## Install

```bash
bunx bunny add auth-jwt
```

Wires the alias `@bunnyts/auth-jwt` to `src/bunny/auth-jwt/` (configurable in `bunny.config.json`). See [bunnyts.bonafe.org](https://bunnyts.bonafe.org) for the full registry.

## Usage

```ts
import { Bunny, ok } from "@bunnyts/core"
import { authJwt } from "@bunnyts/auth-jwt"

export default new Bunny()
  .use(authJwt({ secret: process.env.JWT_SECRET! }))
  .get("/me", ({ ctx }) => ok({ user: ctx.user }))
  .listen(3000)
```

## Docs

Full guide and API reference: **[bunnyts.bonafe.org/docs/packages/auth-jwt](https://bunnyts.bonafe.org/docs/packages/auth-jwt)**.

## License

MIT
