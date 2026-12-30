/** Exercise: per-request context with `derive()`, and two middleware. */
import type { Exercise } from "../types"

const starter = `import { Bunny, type Middleware, ok, unauthorized } from "@bunnyts/core"

// 2. Copy ctx.requestId to an x-request-id header on the response.
const echoRequestId: Middleware = async ({ next }) => {
  return next()
}

// 3. Paths under /admin answer 401 with code "missing_token"
//    unless the Authorization header is "Bearer demo-token".
const requireToken: Middleware = async ({ next }) => {
  return next()
}

export default new Bunny()
  // 1. requestId is the x-request-id request header, or a new crypto.randomUUID().
  .derive(() => ({ requestId: "todo" }))
  .use(echoRequestId)
  .use(requireToken)
  .get("/ping", ({ ctx }) => ok({ requestId: ctx.requestId }))
  .get("/admin/stats", () => ok({ users: 42 }))
`

const solution = `import { Bunny, type Middleware, ok, unauthorized } from "@bunnyts/core"

const echoRequestId: Middleware<{ requestId: string }> = async ({ ctx, next }) => {
  const res = await next()
  if (res instanceof Response) res.headers.set("x-request-id", ctx.requestId)
  return res
}

const requireToken: Middleware = async ({ req, path, next }) => {
  if (path.startsWith("/admin") && req.headers.get("authorization") !== "Bearer demo-token") {
    return unauthorized({ code: "missing_token" })
  }
  return next()
}

export default new Bunny()
  .derive(({ req }) => ({
    requestId: req.headers.get("x-request-id") ?? crypto.randomUUID(),
  }))
  .use(echoRequestId)
  .use(requireToken)
  .get("/ping", ({ ctx }) => ok({ requestId: ctx.requestId }))
  .get("/admin/stats", () => ok({ users: 42 }))
`

export const middleware: Exercise = {
  starter: { entry: "src/app.ts", files: { "src/app.ts": starter } },
  solution: { entry: "src/app.ts", files: { "src/app.ts": solution } },
  checks: [
    {
      label: "The handler sees the request id the client sent",
      request: { method: "GET", path: "/ping", headers: { "x-request-id": "req-7" } },
      expect: { status: 200, json: { requestId: "req-7" } },
    },
    {
      label: "The response carries it back in x-request-id",
      request: { method: "GET", path: "/ping", headers: { "x-request-id": "req-8" } },
      expect: { status: 200, header: { name: "x-request-id", value: "req-8" } },
    },
    {
      label: "A request without one still gets an x-request-id",
      request: { method: "GET", path: "/ping", headers: {} },
      expect: { status: 200, header: { name: "x-request-id" } },
    },
    {
      label: 'GET /admin/stats without a token answers 401 "missing_token"',
      request: { method: "GET", path: "/admin/stats", headers: {} },
      expect: { status: 401, json: { code: "missing_token" } },
    },
    {
      label: "With the token it reaches the handler",
      request: {
        method: "GET",
        path: "/admin/stats",
        headers: { authorization: "Bearer demo-token" },
      },
      expect: { status: 200, json: { users: 42 } },
    },
  ],
}
