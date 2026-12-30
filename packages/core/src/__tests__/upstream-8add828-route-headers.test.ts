/**
 * Ported from upstream 8add828, part (a): the headers a route declares in `meta.headers`
 * are on every response of that route, errors included, with or without the default
 * security headers, and a header staged by the handler does not replace them.
 */
import { describe, expect, test } from "bun:test"
import { BunnyError, bunny, ok, text } from "../index.ts"

/** A body schema asking for one field of one type. */
function fieldSchema(key: string, type: string) {
  return {
    "~standard": {
      version: 1 as const,
      vendor: "test",
      validate(input: unknown) {
        const value = (input as Record<string, unknown> | null)?.[key]
        if (typeof value === type) return { value: input as Record<string, unknown> }
        return { issues: [{ message: `${key} must be ${type}`, path: [key] }] }
      },
    },
  }
}

const NO_STORE = { meta: { headers: { "cache-control": "no-store" } } }
const forbidden = () => new BunnyError({ status: 403, code: "forbidden", message: "Forbidden" })
const json = (body: string): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json", "content-length": String(body.length) },
  body,
})

for (const headers of [true, false]) {
  describe(`route headers, security.headers: ${headers}`, () => {
    const app = () =>
      bunny({ security: { headers } })
        .get("/ok", NO_STORE, () => ({ a: 1 }))
        .get("/text", NO_STORE, () => "plain")
        .get("/throws", NO_STORE, () => {
          throw forbidden()
        })
        .get("/throws-later", NO_STORE, async () => {
          await Promise.resolve()
          throw forbidden()
        })
        .get("/crashes", NO_STORE, () => {
          throw new Error("not for clients")
        })
        .post("/validates", { body: fieldSchema("name", "string"), ...NO_STORE }, ({ body }) =>
          ok(body),
        )
    const get = (path: string, built = app().build()) =>
      built.fetch(new Request(`http://localhost${path}`))

    test("a successful response has them", async () => {
      for (const path of ["/ok", "/text"]) {
        const res = await get(path)
        expect(res.status).toBe(200)
        expect(res.headers.get("cache-control")).toBe("no-store")
      }
    })

    test("an error thrown by the handler has them, sync or async", async () => {
      for (const path of ["/throws", "/throws-later"]) {
        const res = await get(path)
        expect(res.status).toBe(403)
        expect(res.headers.get("cache-control")).toBe("no-store")
      }
      const crash = await get("/crashes")
      expect(crash.status).toBe(500)
      expect(crash.headers.get("cache-control")).toBe("no-store")
    })

    test("a body that fails validation, is not JSON, or is too large has them", async () => {
      const built = app().build()
      const post = (init: RequestInit) =>
        built.fetch(new Request("http://localhost/validates", init))
      const invalid = await post(json(JSON.stringify({ name: 123 })))
      expect(invalid.status).toBe(400)
      expect(invalid.headers.get("cache-control")).toBe("no-store")
      const broken = await post(json("{bad"))
      expect(broken.status).toBe(400)
      expect(broken.headers.get("cache-control")).toBe("no-store")

      const small = bunny({ security: { headers } })
        .post("/small", { ...NO_STORE, meta: { ...NO_STORE.meta, bodyLimitBytes: 8 } }, () => "ok")
        .build()
      const large = await small.fetch(
        new Request("http://localhost/small", json(JSON.stringify({ name: "x".repeat(64) }))),
      )
      expect(large.status).toBe(413)
      expect(large.headers.get("cache-control")).toBe("no-store")
    })

    test("a handler that times out has them", async () => {
      const built = bunny({ security: { headers } })
        .get("/slow", { meta: { ...NO_STORE.meta, timeoutMs: 5 } }, async () => {
          await Bun.sleep(200)
          return "late"
        })
        .build()
      for (const withHook of [false, true]) {
        const target = withHook
          ? bunny({ security: { headers } })
              .plugin({ name: "hook", request: { before() {} } })
              .get("/slow", { meta: { ...NO_STORE.meta, timeoutMs: 5 } }, async () => {
                await Bun.sleep(200)
                return "late"
              })
              .build()
          : built
        const res = await get("/slow", target)
        expect(res.status).toBe(504)
        expect(res.headers.get("cache-control")).toBe("no-store")
      }
    })

    test("a custom formatError keeps them", async () => {
      const built = bunny({
        security: { headers },
        formatError: (err) => Response.json({ custom: err.code }, { status: err.status }),
      })
        .get("/throws", NO_STORE, () => {
          throw forbidden()
        })
        .build()
      const res = await get("/throws", built)
      expect(await res.json()).toEqual({ custom: "forbidden" })
      expect(res.headers.get("cache-control")).toBe("no-store")
    })

    test("with a request hook, on the full path", async () => {
      const built = app()
        .plugin({ name: "hook", request: { before() {} } })
        .build()
      for (const [path, status] of [
        ["/ok", 200],
        ["/throws", 403],
      ] as const) {
        const res = await get(path, built)
        expect(res.status).toBe(status)
        expect(res.headers.get("cache-control")).toBe("no-store")
      }
    })

    test("a header staged by the handler does not replace a declared one", async () => {
      const built = bunny({ security: { headers } })
        .get("/object", NO_STORE, ({ responseHeaders }) => {
          responseHeaders.set("cache-control", "public, max-age=60")
          responseHeaders.set("x-custom", "kept")
          return { ok: true }
        })
        .get("/response", NO_STORE, ({ responseHeaders }) => {
          responseHeaders.set("cache-control", "public, max-age=60")
          responseHeaders.set("x-custom", "kept")
          return text("ok")
        })
        .build()
      for (const path of ["/object", "/response"]) {
        const res = await get(path, built)
        expect(res.headers.get("cache-control")).toBe("no-store")
        expect(res.headers.get("x-custom")).toBe("kept")
      }
    })

    test("a declared header cannot bring Server back", async () => {
      const built = bunny({ security: { headers } })
        .get("/throws", { meta: { headers: { Server: "mine", "x-route": "1" } } }, () => {
          throw forbidden()
        })
        .build()
      const res = await get("/throws", built)
      expect(res.headers.get("x-route")).toBe("1")
      expect(res.headers.get("server")).toBeNull()
    })

    test("a route without declared headers gains none", async () => {
      const built = bunny({ security: { headers } })
        .get("/throws", () => {
          throw forbidden()
        })
        .build()
      expect((await get("/throws", built)).headers.get("cache-control")).toBeNull()
    })

    test("under Bun.serve, through the native routes", async () => {
      const built = app().build()
      const server = Bun.serve({ port: 0, routes: built.routes, fetch: built.fetch })
      const at = (path: string, init?: RequestInit) =>
        fetch(`http://127.0.0.1:${server.port}${path}`, init)
      try {
        for (const [path, status] of [
          ["/ok", 200],
          ["/text", 200],
          ["/throws", 403],
          ["/throws-later", 403],
        ] as const) {
          const res = await at(path)
          expect(res.status).toBe(status)
          expect(res.headers.get("cache-control")).toBe("no-store")
        }
        for (const body of [JSON.stringify({ name: 42 }), "{bad"]) {
          const res = await at("/validates", json(body))
          expect(res.status).toBe(400)
          expect(res.headers.get("cache-control")).toBe("no-store")
        }
      } finally {
        await server.stop(true)
      }
    })
  })
}
