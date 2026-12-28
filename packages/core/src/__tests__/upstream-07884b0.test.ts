/**
 * Regressions for the fixes adapted from upstream commit 07884b0 (see `docs/upstream.md`).
 * Each test fails without its fix.
 */

import { afterEach, describe, expect, test } from "bun:test"
import { Bunny, createError, route } from "../index.ts"

type Built = ReturnType<Bunny["build"]>

const servers: Array<ReturnType<typeof Bun.serve>> = []
afterEach(async () => {
  while (servers.length > 0) await servers.pop()?.stop(true)
})

/** The app behind a real socket, as `.listen()` serves it. */
function serve(api: Built): string {
  const server = Bun.serve({ port: 0, hostname: "127.0.0.1", routes: api.routes, fetch: api.fetch })
  servers.push(server)
  return `http://127.0.0.1:${server.port}`
}

const requireBearer = ({ req }: { readonly req: Request }) => {
  if (req.headers.get("authorization") !== "Bearer secret") {
    throw createError({ status: 401, code: "unauthorized", message: "Auth required" })
  }
  return { authed: true }
}

describe("static routes behind Bun.serve", () => {
  test("derive() auth runs before a static route answers", async () => {
    const api = new Bunny()
      .derive(requireBearer)
      .use(route.get("/secret").staticJson({ classified: true }))
      .build()
    const base = serve(api)

    expect((await api.fetch(new Request("http://local/secret"))).status).toBe(401)
    expect((await fetch(`${base}/secret`)).status).toBe(401)
    const allowed = await fetch(`${base}/secret`, { headers: { authorization: "Bearer secret" } })
    expect(allowed.status).toBe(200)
    expect(await allowed.json()).toEqual({ classified: true })
  })

  test("method override is refused on a static route, as in app.fetch()", async () => {
    const api = new Bunny().use(route.get("/health").staticJson({ ok: true })).build()
    const base = serve(api)

    expect((await api.fetch(new Request("http://local/health?_method=DELETE"))).status).toBe(400)
    expect((await fetch(`${base}/health?_method=DELETE`)).status).toBe(400)
    const viaHeader = await fetch(`${base}/health`, {
      headers: { "x-http-method-override": "DELETE" },
    })
    expect(viaHeader.status).toBe(400)

    const plain = await fetch(`${base}/health`)
    expect(plain.status).toBe(200)
    expect(plain.headers.get("x-content-type-options")).toBe("nosniff")
    expect(await plain.json()).toEqual({ ok: true })
    // The prebaked response is cloned per request, so a second one still has its body.
    expect(await (await fetch(`${base}/health`)).json()).toEqual({ ok: true })
  })

  test("a static route is mounted as a Response only when no check reads the URL", () => {
    const routes = [route.get("/health").staticJson({ ok: true })]
    const strict = new Bunny().use(routes).build()
    expect(typeof (strict.routes["/health"] as Record<string, unknown>).GET).toBe("function")

    const relaxed = new Bunny({ security: { rejectMethodOverride: false, hstsEnv: false } })
      .use(routes)
      .build()
    expect((relaxed.routes["/health"] as Record<string, unknown>).GET).toBeInstanceOf(Response)
  })
})

describe("route headers", () => {
  test("meta.headers can't set Server", async () => {
    const api = new Bunny()
      .get("/legacy", { meta: { headers: { Deprecation: "true", Server: "hidden" } } }, () => ({
        legacy: true,
      }))
      .build()
    const base = serve(api)

    for (const res of [
      await api.fetch(new Request("http://local/legacy")),
      await fetch(`${base}/legacy`),
    ]) {
      expect(res.headers.get("deprecation")).toBe("true")
      expect(res.headers.get("server")).toBeNull()
    }
  })
})

describe("body limits when Content-Length understates the stream", () => {
  /** A stream of 28-byte JSON chunks that counts how many were asked for. */
  function endlessJson(): { readonly body: ReadableStream<Uint8Array>; pulled: () => number } {
    let pulled = 0
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++
        if (pulled > 20) return controller.close()
        controller.enqueue(new TextEncoder().encode('{"x":"01234567890123456789"}'))
      },
    })
    return { body, pulled: () => pulled }
  }

  const understated = (body: BodyInit, type: string) =>
    new Request("http://local/upload", {
      method: "POST",
      headers: { "content-type": type, "content-length": "4" },
      body,
    })

  test("a JSON body stops being read at the limit", async () => {
    const api = new Bunny()
      .post("/upload", { meta: { bodyLimitBytes: 32 } }, ({ body }) => ({ body }))
      .build()
    const stream = endlessJson()
    const res = await api.fetch(understated(stream.body, "application/json"))
    expect(res.status).toBe(413)
    expect(stream.pulled()).toBeLessThan(5)
  })

  test("the same holds on the full pipeline, behind derive()", async () => {
    const api = new Bunny()
      .derive(() => ({ tenant: "t1" }))
      .post("/upload", { meta: { bodyLimitBytes: 32 } }, ({ body }) => ({ body }))
      .build()
    const stream = endlessJson()
    const res = await api.fetch(understated(stream.body, "application/json"))
    expect(res.status).toBe(413)
    expect(stream.pulled()).toBeLessThan(5)
  })

  test("a rawBody route is limited too", async () => {
    const api = new Bunny()
      .post("/upload", { meta: { rawBody: true, bodyLimitBytes: 16 } }, async ({ req }) => ({
        length: (await req.text()).length,
      }))
      .build()
    const res = await api.fetch(understated("x".repeat(64), "text/plain"))
    expect(res.status).toBe(413)

    const honest = await api.fetch(
      new Request("http://local/upload", { method: "POST", body: "x".repeat(8) }),
    )
    expect(await honest.json()).toEqual({ length: 8 })
  })
})

describe("sub-app context", () => {
  test("decorate() and derive() keep Symbol keys", async () => {
    const DECORATED = Symbol("decorated")
    const DERIVED = Symbol("derived")
    const sub = new Bunny()
      .decorate(() => ({ [DECORATED]: "dec" }))
      .derive(() => ({ [DERIVED]: "der" }))
      .get("/check", ({ ctx }) => {
        const bag = ctx as unknown as Record<symbol, unknown>
        return { decorated: bag[DECORATED], derived: bag[DERIVED] }
      })
    const root = new Bunny().use("/sub", sub).build()
    const res = await root.fetch(new Request("http://local/sub/check"))
    expect(await res.json()).toEqual({ decorated: "dec", derived: "der" })
  })
})

describe("async body schema", () => {
  const Name = {
    "~standard": {
      version: 1 as const,
      vendor: "test",
      async validate(value: unknown) {
        await Bun.sleep(1)
        const name = (value as { name?: unknown } | null)?.name
        return typeof name === "string" && name.length > 0
          ? { value: { name } }
          : { issues: [{ message: "name is required" }] }
      },
    },
  }

  const api = () =>
    new Bunny()
      .post("/validate", { body: Name }, ({ body }) => {
        if (body.name === "boom") {
          throw createError({ status: 422, code: "handler_boom", message: "Refused." })
        }
        return { ok: true }
      })
      .build()

  const post = (base: string, body: string) =>
    new Request(`${base}/validate`, {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": String(body.length) },
      body,
    })

  test("a failed validation answers 400, and a handler error keeps its status", async () => {
    const built = api()
    const base = serve(built)
    const statuses = [
      (await built.fetch(post("http://local", '{"name":""}'))).status,
      (await built.fetch(post("http://local", '{"name":"boom"}'))).status,
      (await fetch(post(base, '{"name":""}'))).status,
      (await fetch(post(base, '{"name":"boom"}'))).status,
    ]
    expect(statuses).toEqual([400, 422, 400, 422])
  })
})
