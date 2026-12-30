/** `defer()`: tasks that run after the response, on every path a handler can take. */

import { describe, expect, test } from "bun:test"
import { BunnyError, bunny } from "../index.ts"

const tick = (): Promise<void> => Bun.sleep(5)

/** A body schema that accepts anything, so the route takes the validated path. */
const anyBody = {
  "~standard": {
    version: 1 as const,
    vendor: "test",
    validate: (value: unknown) => ({ value: value as Record<string, unknown> }),
  },
}

describe("defer()", () => {
  test("runs after the response is produced, in the order queued", async () => {
    const order: string[] = []
    const app = bunny()
      .get("/sync", ({ defer }) => {
        defer(() => void order.push("first"))
        defer(async () => {
          await tick()
          order.push("second")
        })
        defer(() => void order.push("third"))
        order.push("handler")
        return { ok: true }
      })
      .build()

    const res = await app.fetch(new Request("http://localhost/sync"))
    expect(res.status).toBe(200)
    // The client has its response while the task that waits is still running.
    expect(order).toEqual(["handler", "first"])
    await app.dispose()
    expect(order).toEqual(["handler", "first", "second", "third"])
  })

  test("runs on async handlers, validated bodies, hooked apps and listening servers", async () => {
    const ran: string[] = []
    const app = bunny()
      .plugin({ name: "hooked", request: { before() {} } })
      .get("/async", async ({ defer }) => {
        await tick()
        defer(() => void ran.push("async"))
        return "ok"
      })
      .post("/body", { body: anyBody }, ({ defer, body }) => {
        defer(() => void ran.push(`body:${String(body.name)}`))
        return { ok: true }
      })
    const built = app.build()
    await built.fetch(new Request("http://localhost/async"))
    await built.fetch(
      new Request("http://localhost/body", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Ada" }),
      }),
    )
    await built.dispose()
    expect(ran).toEqual(["async", "body:Ada"])

    const served: string[] = []
    const server = bunny()
      .get("/plain", ({ defer }) => {
        defer(() => void served.push("plain"))
        return { ok: true }
      })
      .get("/users/:id", ({ defer, params }) => {
        defer(() => void served.push(`user:${params.id}`))
        return "ok"
      })
      .post("/echo", ({ defer }) => {
        defer(() => void served.push("post"))
        return { ok: true }
      })
    server.listen({ port: 0, hostname: "127.0.0.1", banner: false, drain: false })
    const base = `http://127.0.0.1:${server.server?.port}`
    expect((await fetch(`${base}/plain`)).status).toBe(200)
    expect((await fetch(`${base}/users/7`)).status).toBe(200)
    const posted = await fetch(`${base}/echo`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    })
    expect(posted.status).toBe(200)
    await server.close()
    expect(served).toEqual(["plain", "user:7", "post"])
  })

  test("still runs when the handler fails, and a failing task does not stop the next", async () => {
    const ran: string[] = []
    const errors: unknown[] = []
    const original = console.error
    console.error = (...args: unknown[]) => void errors.push(args[0])
    try {
      const app = bunny()
        .get("/throws", ({ defer }) => {
          defer(() => {
            throw new Error("task failed")
          })
          defer(() => void ran.push("after-sync-throw"))
          throw new BunnyError({ status: 409, code: "conflict", message: "Conflict" })
        })
        .get("/rejects", async ({ defer }) => {
          defer(() => void ran.push("after-rejection"))
          await tick()
          throw new BunnyError({ status: 409, code: "conflict", message: "Conflict" })
        })
        .build()

      expect((await app.fetch(new Request("http://localhost/throws"))).status).toBe(409)
      expect((await app.fetch(new Request("http://localhost/rejects"))).status).toBe(409)
      await app.dispose()
      expect(ran).toEqual(["after-sync-throw", "after-rejection"])
      expect(errors).toContain("bunny: deferred task failed")
    } finally {
      console.error = original
    }
  })

  test("refuses a 65th task, a non-function, and a call after the response", async () => {
    let late: ((task: () => void) => void) | undefined
    const app = bunny()
      .get("/many", ({ defer }) => {
        for (let i = 0; i < 65; i++) defer(() => {})
        return "ok"
      })
      .get("/bad", ({ defer }) => {
        // @ts-expect-error a task must be a function
        defer("not a function")
        return "ok"
      })
      .get("/late", ({ defer }) => {
        defer(() => {})
        late = defer
        return "ok"
      })
      .build()

    const original = console.error
    console.error = () => {}
    try {
      expect((await app.fetch(new Request("http://localhost/many"))).status).toBe(500)
      expect((await app.fetch(new Request("http://localhost/bad"))).status).toBe(500)
    } finally {
      console.error = original
    }
    expect((await app.fetch(new Request("http://localhost/late"))).status).toBe(200)
    expect(() => late?.(() => {})).toThrow("after the response")
    await app.dispose()
  })

  test("keeps staged headers and cookies on a response that also defers", async () => {
    const app = bunny()
      .get("/both", ({ defer, responseHeaders }) => {
        responseHeaders.set("x-trace", "abc")
        defer(() => {})
        return { ok: true }
      })
      .build()
    const res = await app.fetch(new Request("http://localhost/both"))
    expect(res.headers.get("x-trace")).toBe("abc")
    expect(res.headers.get("x-content-type-options")).toBe("nosniff")
    await app.dispose()
  })
})
