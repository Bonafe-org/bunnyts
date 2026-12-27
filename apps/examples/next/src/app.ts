/** The API: sessions, CSRF protection, and the routes in `router.ts`. */

import { Bunny } from "@bunnyts/core"
import { log } from "@bunnyts/log"
import { csrfGuard, session } from "@bunnyts/session"
import { router } from "./router.ts"

const secret = process.env.SESSION_SECRET
if (!secret) throw new Error("Set SESSION_SECRET to 32 random bytes or more")

// Browsers refuse Secure cookies over plain http, except some of them on localhost.
const secure = process.env.NODE_ENV === "production"

const app = new Bunny({ port: Number(process.env.PORT ?? 3001) })
  .use(log({ service: "my-bunny-app" }))
  .use(session({ secret, secure }))
  .use(csrfGuard({ secure }))
  .router(router)

export default app
