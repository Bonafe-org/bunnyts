/** Every route, as one object. The web client's types and method names come from it. */

import { type AppContext, createError, created, noContent, ok, route } from "@bunnyts/core"
// Adds `ctx.session` to the context type, also for the web app, which only loads this file.
import type {} from "@bunnyts/session"
import { Credentials, NewNote, type User } from "./contracts.ts"
import { addNote, checkPassword, listNotes } from "./store.ts"

function requireUser(ctx: AppContext): User {
  const user = ctx.session?.get<User>("user")
  if (!user) throw createError({ status: 401, code: "signed_out", message: "Sign in first." })
  return user
}

export const router = {
  health: route.get("/health").handle(() => ok({ ok: true })),
  auth: {
    login: route
      .post("/auth/login")
      .body(Credentials)
      .handle(async ({ body, ctx }) => {
        const user = await checkPassword(body.email, body.password)
        if (!user) {
          throw createError({
            status: 401,
            code: "wrong_credentials",
            message: "Wrong email or password.",
          })
        }
        // A new id on login, so a session id planted beforehand is worthless.
        ctx.session?.regenerate()
        ctx.session?.set("user", user)
        return ok(user)
      }),
    logout: route.post("/auth/logout").handle(({ ctx }) => {
      ctx.session?.destroy()
      return noContent()
    }),
    me: route.get("/auth/me").handle(({ ctx }) => ok(requireUser(ctx))),
  },
  notes: {
    list: route.get("/notes").handle(({ ctx }) => ok(listNotes(requireUser(ctx).id))),
    create: route
      .post("/notes")
      .body(NewNote)
      .handle(({ body, ctx }) => created(addNote(requireUser(ctx).id, body.title))),
  },
}
