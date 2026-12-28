# @bunnyts/oauth

Zero-dependency OAuth 2.1 and OpenID Connect sign-in for BunnyTS.

- Enforces PKCE (`S256`), signed `HttpOnly` transaction cookies, constant-time `state`/`nonce` checks, and OIDC JWKS ID-token verification.
- Automatically rotates the session ID (`ctx.session.regenerate()`) on login to prevent session fixation.
- Wires the signed-in user onto `ctx.auth` so `ctx.auth.require()` and `requireSession()` work identically to `@bunnyts/better-auth`, `@bunnyts/clerk`, `@bunnyts/supabase`, and `@bunnyts/workos`.

## Install

```bash
bunx bunny add oauth
```

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { github, google, oauth, requireSession } from "@bunnyts/oauth"
import { session } from "@bunnyts/session"

const auth = oauth({
  providers: [
    google({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
    github({
      clientId: process.env.GITHUB_CLIENT_ID!,
      clientSecret: process.env.GITHUB_CLIENT_SECRET!,
    }),
  ],
  redirectBase: process.env.APP_URL!,
  cookieSecret: process.env.SESSION_SECRET!,
  onSignIn: async ({ provider, profile }) => ({
    id: `${provider}:${profile.sub}`,
    email: profile.email,
    name: profile.name,
  }),
})

export default new Bunny()
  .use(session({ secret: process.env.SESSION_SECRET! }))
  .use(auth)
  .get("/me", { use: [requireSession()] }, async ({ ctx }) => ({
    user: await ctx.auth.require(),
  }))
```

## Docs

Full guide and API reference: **[bunnyts.bonafe.org/docs/packages/oauth](https://bunnyts.bonafe.org/docs/packages/oauth)**.

## License

MIT
