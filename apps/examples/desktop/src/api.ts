/** The API: its routes, and who may call them. Both `app.ts` and `sidecar.ts` serve it. */

import {
  Bunny,
  type Middleware,
  createError,
  created,
  ok,
  route,
  timingSafeEqualStr,
} from "@bunnyts/core"
import { cors } from "@bunnyts/cors"
import { log } from "@bunnyts/log"
import { NewNote } from "./contracts.ts"
import type { Store } from "./store.ts"

/** Where the UI runs: Tauri on Windows, Tauri elsewhere, and Vite during development. */
export const ORIGINS = ["http://tauri.localhost", "tauri://localhost", "http://localhost:1420"]

export const createRouter = (store: Store) => ({
  notes: {
    list: route.get("/notes").handle(() => ok(store.list())),
    create: route
      .post("/notes")
      .body(NewNote)
      .handle(({ body }) => created(store.add(body.title))),
  },
})

export type Router = ReturnType<typeof createRouter>

/** Refuses other web pages by `Origin`, and other programs by the token. */
function guard(token: string): Middleware {
  return ({ req, next }) => {
    const origin = req.headers.get("origin")
    if (origin !== null && !ORIGINS.includes(origin)) {
      throw createError({ status: 403, code: "wrong_origin", message: "Origin not allowed." })
    }
    if (!timingSafeEqualStr(req.headers.get("authorization") ?? "", `Bearer ${token}`)) {
      throw createError({ status: 401, code: "wrong_token", message: "Wrong access key." })
    }
    return next()
  }
}

export function createApi(options: { readonly token: string; readonly store: Store }) {
  if (options.token.length < 32) throw new Error("The API token needs 32 characters or more")
  return new Bunny()
    .use(log({ service: "my-bunny-app" }))
    .use(cors({ origin: ORIGINS }))
    .use(guard(options.token))
    .router(createRouter(options.store))
}
