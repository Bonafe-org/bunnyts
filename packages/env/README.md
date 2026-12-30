# @bunnyts/env

Type-safe environment variables and secrets for Bun.

- **Zero dependencies** — built-in `e.*` Standard Schema v1 builders (`string`, `port`, `bool`, `int`, `number`, `url`, `enum`, `csv`, `json`, `duration`), or mix freely with Valibot, Zod, and ArkType.
- **First-class `secret()`** — refuses empty/short secrets at boot, masks values in `console.log(env)`, `Bun.inspect(env)`, and `JSON.stringify(env)`, strips secret values from error messages, and feeds `SECRET_PATHS` directly to `@bunnyts/log`.
- **Bun-native hosting presets** — `fly()`, `railway()`, `render()`, `vercel()`, `nodeEnv()`, plus first-party presets (`stripeEnv()`, `upstashEnv()`, `sentryEnv()`, `langsmithEnv()`, `supabaseEnv()`, `clerkEnv()`).
- **`.env.example` generation** — `toEnvExample(env)` emits documented templates without ever leaking live values.

## Install

```bash
bunny add env
```

## Usage

```ts
import { createEnv, e, fly, bunnyEnv, secret } from "@bunnyts/env"
import { Bunny, ok } from "@bunnyts/core"
import { log } from "@bunnyts/log"

export const env = createEnv({
  extends: [fly()],
  server: {
    PORT: e.port({ default: 3000 }),
    DEBUG: e.bool({ default: false }),
    DATABASE_URL: secret(e.url({ protocols: ["postgres", "postgresql"] })),
    JWT_SECRET: secret(e.string({ minLength: 32 })),
    ALLOWED_ORIGINS: e.csv({ default: [] }),
  },
})

export default new Bunny()
  .env(bunnyEnv(env))
  .use(log())
  .get("/health", () => ok({ ok: true, region: env.FLY_REGION ?? "local" }))
```
