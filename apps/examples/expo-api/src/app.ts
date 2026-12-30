/**
 * The API behind the Expo example: sign-in with tokens that renew, a profile, an upload,
 * a stream, a slow route to cancel, and a WebSocket.
 */

import { Bunny, BunnyError, noContent, ok, route, sse } from "@bunnyts/core"
import * as z from "zod"
import { type TokenStore, tokenStore } from "./tokens.ts"

/** The example's only account. A real app checks a password hash in its database. */
const DEMO = { email: "ada@example.com", password: "correct horse battery staple", name: "Ada" }

const Tokens = z.object({ access: z.string(), refresh: z.string(), expiresIn: z.number() })

export interface ApiOptions {
  readonly tokens?: TokenStore
  /** Called with the device's self-test report (`tools/integration-expo.ts` waits for it). */
  readonly onReport?: (report: unknown) => void
}

export function buildRouter(options: ApiOptions = {}) {
  const tokens = options.tokens ?? tokenStore()

  const bearer = (req: Request): string =>
    /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get("authorization") ?? "")?.[1] ?? ""
  const user = (req: Request): string => {
    const who = tokens.verify(bearer(req))
    if (who === null) {
      throw new BunnyError({ status: 401, code: "unauthorized", message: "Sign in." })
    }
    return who
  }

  return {
    health: route
      .get("/health")
      .responses({ 200: z.object({ ok: z.boolean() }) })
      .handle(() => ok({ ok: true })),
    auth: {
      login: route
        .post("/auth/login")
        .body(z.object({ email: z.string().max(200), password: z.string().max(200) }))
        .responses({ 200: Tokens })
        .handle(({ body }) => {
          if (body.email !== DEMO.email || body.password !== DEMO.password) {
            throw new BunnyError({
              status: 401,
              code: "bad_credentials",
              message: "Wrong email or password.",
            })
          }
          return ok(tokens.signIn(DEMO.email))
        }),
      refresh: route
        .post("/auth/refresh")
        .body(z.object({ refresh: z.string().max(200) }))
        .responses({ 200: Tokens })
        .handle(({ body }) => {
          const pair = tokens.rotate(body.refresh)
          if (!pair) {
            throw new BunnyError({ status: 401, code: "session_ended", message: "Sign in again." })
          }
          return ok(pair)
        }),
      logout: route.post("/auth/logout").handle(({ req }) => {
        tokens.signOut(bearer(req))
        return noContent()
      }),
    },
    me: route
      .get("/me")
      .responses({ 200: z.object({ email: z.string(), name: z.string() }) })
      .handle(({ req }) => ok({ email: user(req), name: DEMO.name })),
    notes: {
      get: route
        .get("/notes/:id")
        .responses({ 200: z.object({ id: z.string(), title: z.string() }) })
        .handle(({ req, params }) => {
          user(req)
          if (params.id !== "n1") {
            throw new BunnyError({ status: 404, code: "note_missing", message: "No such note." })
          }
          return ok({ id: "n1", title: "Buy carrots" })
        }),
    },
    upload: route
      .post("/upload")
      .responses({ 200: z.object({ name: z.string(), bytes: z.number(), text: z.string() }) })
      .handle(async ({ req, body }) => {
        user(req)
        const file = body instanceof FormData ? body.get("file") : null
        if (!(file instanceof File) || file.size > 64 * 1024) {
          throw new BunnyError({
            status: 400,
            code: "bad_upload",
            message: "Send one file of up to 64 KB as `file`.",
          })
        }
        return ok({ name: file.name, bytes: file.size, text: await file.text() })
      }),
    slow: route.get("/slow").handle(async ({ req }) => {
      user(req)
      await Bun.sleep(10_000)
      return ok({ done: true })
    }),
    ticks: route.get("/ticks").handle(({ req }) => {
      user(req)
      return sse(
        (async function* () {
          for (const n of [1, 2, 3]) {
            yield { event: "tick", data: String(n) }
            await Bun.sleep(150)
          }
        })(),
      )
    }),
    selftest: route
      .post("/selftest/report")
      .body(
        z.object({
          platform: z.string().max(200),
          results: z
            .array(
              z.object({
                name: z.string().max(200),
                ok: z.boolean(),
                detail: z.string().max(2_000),
              }),
            )
            .max(50),
        }),
      )
      .handle(({ body }) => {
        options.onReport?.(body)
        return noContent()
      }),
  }
}

export type Router = ReturnType<typeof buildRouter>

export function buildApp(options: ApiOptions = {}) {
  const tokens = options.tokens ?? tokenStore()
  return (
    new Bunny()
      .router(buildRouter({ ...options, tokens }))
      // A phone's WebSocket can't set an `Authorization` header, and a token in the URL ends
      // up in logs. So the token travels in each message.
      .ws("/echo", {
        message: z.object({ token: z.string().max(200), text: z.string().max(1_000) }),
        onMessage({ message }) {
          const user = tokens.verify(message.token)
          return user === null ? { error: "unauthorized" } : { echo: message.text, user }
        },
      })
      .build()
  )
}
