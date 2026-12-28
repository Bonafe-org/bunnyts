/**
 * A `rawBody` route keeps its body limit on every method, or the app refuses to start.
 * Adapted from upstream commit ecb0f8b (see `docs/upstream.md`).
 */

import { describe, expect, test } from "bun:test"
import { Bunny, app, group, route } from "../index.ts"

const readLength = async ({ req }: { readonly req: Request }) => ({
  bytes: (await req.text()).length,
})
const oversized = "x".repeat(1_000)
const send = (body: string) => new Request("http://local/hook", { method: "OPTIONS", body })

describe("rawBody on a method without a body", () => {
  test("a Bunny route declared with rawBody keeps the limit", async () => {
    const api = new Bunny({ security: { bodyLimitBytes: 16 } })
      .options("/hook", { rawBody: true }, readLength)
      .build()

    expect((await api.fetch(send(oversized))).status).toBe(413)
    const small = await api.fetch(send("ok"))
    expect(small.status).toBe(200)
    expect(await small.json()).toEqual({ bytes: 2 })
  })

  test("the route's own bodyLimitBytes applies", async () => {
    const api = new Bunny()
      .options("/hook", { rawBody: true, bodyLimitBytes: 8 }, readLength)
      .build()

    expect((await api.fetch(send("123456789"))).status).toBe(413)
  })

  test("a route with no body reader does not start", () => {
    const unbounded = route.options("/hook").rawBody().handle(readLength)

    expect(() => app({ routes: [unbounded] })).toThrow(/OPTIONS \/hook sets `rawBody`/)
    expect(() => new Bunny().use(unbounded).build()).toThrow(/has no body reader/)
  })

  test("rawBody set for a whole group does not start with a GET inside", () => {
    const hooks = group("/hooks")
      .meta({ rawBody: true })
      .add(route.get("/verify").handle(() => "ok"))

    expect(() => app({ groups: [hooks] })).toThrow(/GET \/hooks\/verify sets `rawBody`/)
  })

  test("POST and DELETE keep working as before", async () => {
    const api = new Bunny({ security: { bodyLimitBytes: 16 } })
      .use(route.post("/hook").rawBody().handle(readLength))
      .use(route.delete("/hook").rawBody().handle(readLength))
      .build()

    for (const method of ["POST", "DELETE"]) {
      const big = await api.fetch(new Request("http://local/hook", { method, body: oversized }))
      expect(big.status).toBe(413)
      const ok = await api.fetch(new Request("http://local/hook", { method, body: "ok" }))
      expect(await ok.json()).toEqual({ bytes: 2 })
    }
  })
})
