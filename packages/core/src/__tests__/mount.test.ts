/**
 * `app.all()` and `app.mount()`: a mounted Fetch handler sits behind the app's guards and limits.
 * Adapted from upstream commit ecb0f8b (see `docs/upstream.md`).
 */

import { afterEach, describe, expect, test } from "bun:test"
import { Bunny, createError, setClientIp } from "../index.ts"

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

/** What the mounted handler was given. */
const echo = async (req: Request): Promise<Response> => {
  const url = new URL(req.url)
  return Response.json({
    method: req.method,
    path: url.pathname,
    search: url.search,
    forwardedFor: req.headers.get("x-forwarded-for"),
    realIp: req.headers.get("x-real-ip"),
    forwarded: req.headers.get("forwarded"),
    body: req.body === null ? null : await req.text(),
  })
}

const requireBearer = ({ req }: { readonly req: Request }) => {
  if (req.headers.get("authorization") !== "Bearer secret") {
    throw createError({ status: 401, code: "unauthorized", message: "Auth required" })
  }
  return { authed: true }
}

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const

describe("app.all()", () => {
  test("answers every method, behind derive()", async () => {
    const api = new Bunny()
      .derive(requireBearer)
      .all("/any", ({ req }) => ({ method: req.method }))
      .build()

    for (const method of METHODS) {
      const denied = await api.fetch(new Request("http://local/any", { method }))
      expect(denied.status).toBe(401)
      const res = await api.fetch(
        new Request("http://local/any", { method, headers: { authorization: "Bearer secret" } }),
      )
      expect(res.status).toBe(200)
      if (method !== "HEAD") expect(await res.json()).toEqual({ method })
    }
  })

  test("takes route options and a static body", async () => {
    const api = new Bunny()
      .all("/static", "pong")
      .all(
        "/raw",
        { rawBody: true, bodyLimitBytes: 4 },
        async ({ req }) => (await req.text()).length,
      )
      .build()

    expect(
      await (await api.fetch(new Request("http://local/static", { method: "PUT" }))).text(),
    ).toBe("pong")
    const big = new Request("http://local/raw", { method: "OPTIONS", body: "12345" })
    expect((await api.fetch(big)).status).toBe(413)
  })
})

describe("app.mount()", () => {
  test("serves a function or a { fetch } object, with the prefix removed", async () => {
    const counter = {
      calls: 0,
      fetch(req: Request) {
        this.calls++
        return echo(req)
      },
    }
    const api = new Bunny().mount("/fn", echo).mount("/obj/", counter).build()

    for (const [url, path] of [
      ["http://local/fn", "/"],
      ["http://local/fn/", "/"],
      ["http://local/fn/users/42?x=1", "/users/42"],
      ["http://local/obj/deep/er", "/deep/er"],
    ] as const) {
      const res = await api.fetch(new Request(url))
      expect(res.status).toBe(200)
      expect(((await res.json()) as { path: string }).path).toBe(path)
    }
    expect(counter.calls).toBe(1)
    const query = await api.fetch(new Request("http://local/fn/users/42?x=1"))
    expect(((await query.json()) as { search: string }).search).toBe("?x=1")
    expect((await api.fetch(new Request("http://local/fnx"))).status).toBe(404)
  })

  test("every method reaches the handler with its body", async () => {
    const api = new Bunny().mount("/m", echo).build()

    for (const method of METHODS) {
      const hasBody = method !== "GET" && method !== "HEAD"
      const res = await api.fetch(
        new Request("http://local/m/x", { method, ...(hasBody && { body: "hi" }) }),
      )
      expect(res.status).toBe(200)
      if (method === "HEAD") continue
      expect(await res.json()).toMatchObject({ method, body: hasBody ? "hi" : null })
    }
  })

  test("keeps percent-encoding and never forwards a protocol-relative path", async () => {
    const api = new Bunny().mount("/m", echo).build()
    const pathOf = async (url: string) =>
      ((await (await api.fetch(new Request(url))).json()) as { path: string }).path

    expect(await pathOf("http://local/m/a%2Fb/c%20d")).toBe("/a%2Fb/c%20d")
    expect(await pathOf("http://local/m/a%3Fb=1")).toBe("/a%3Fb=1")
    expect(await pathOf("http://local/m//evil.example/x")).toBe("/evil.example/x")
    expect(await pathOf("http://local/m/%2F%2Fevil.example/x")).not.toStartWith("//")
  })

  test("stripPrefix: false, a root mount, an app prefix, and a sub-app", async () => {
    const kept = new Bunny().mount("/keep", echo, { stripPrefix: false }).build()
    const root = new Bunny()
      .get("/health", () => "ok")
      .mount("/", echo)
      .build()
    const prefixed = new Bunny({ prefix: "/api" }).mount("/", echo).mount("/v1", echo).build()
    const nested = new Bunny()
      .use("/outer", new Bunny().mount("/", echo).mount("/in", echo))
      .build()
    const pathOf = async (api: Built, path: string) => {
      const res = await api.fetch(new Request(`http://local${path}`))
      return res.status === 200 ? ((await res.json()) as { path: string }).path : res.status
    }

    expect(await pathOf(kept, "/keep/a")).toBe("/keep/a")
    expect(await (await root.fetch(new Request("http://local/health"))).text()).toBe("ok")
    expect(await pathOf(root, "/")).toBe("/")
    expect(await pathOf(root, "/anything/else")).toBe("/anything/else")
    expect(await pathOf(prefixed, "/api")).toBe("/")
    expect(await pathOf(prefixed, "/api/")).toBe("/")
    expect(await pathOf(prefixed, "/api/x")).toBe("/x")
    expect(await pathOf(prefixed, "/api/v1/x")).toBe("/x")
    expect(await pathOf(nested, "/outer")).toBe("/")
    expect(await pathOf(nested, "/outer/")).toBe("/")
    expect(await pathOf(nested, "/outer/x/y")).toBe("/x/y")
    expect(await pathOf(nested, "/outer/in/z")).toBe("/z")
  })

  test("the app's guards, body limit and error handling stand in front of the handler", async () => {
    let reached = 0
    const api = new Bunny({ security: { bodyLimitBytes: 16 } })
      .derive(requireBearer)
      .mount("/m", (req) => {
        reached++
        if (new URL(req.url).pathname === "/boom") throw new Error("secret detail")
        return echo(req)
      })
      .mount("/big", echo, { bodyLimitBytes: 64 })
      .build()
    const auth = { authorization: "Bearer secret" }

    expect((await api.fetch(new Request("http://local/m/x"))).status).toBe(401)
    expect(reached).toBe(0)

    for (const method of ["POST", "OPTIONS"]) {
      const tooBig = new Request("http://local/m/x", {
        method,
        headers: auth,
        body: "x".repeat(17),
      })
      expect((await api.fetch(tooBig)).status).toBe(413)
    }
    const allowed = new Request("http://local/big", {
      method: "POST",
      headers: auth,
      body: "x".repeat(17),
    })
    expect((await api.fetch(allowed)).status).toBe(200)

    const failed = await api.fetch(new Request("http://local/m/boom", { headers: auth }))
    expect(failed.status).toBe(500)
    expect(await failed.text()).not.toContain("secret detail")
  })

  test("its own middleware runs after the app's, and can stop the request", async () => {
    const order: string[] = []
    const api = new Bunny()
      .use(({ next }) => {
        order.push("app")
        return next()
      })
      .mount("/m", echo, {
        use: [
          ({ req, next }) => {
            order.push("mount")
            if (req.headers.has("x-block")) {
              throw createError({ status: 403, code: "forbidden", message: "Blocked" })
            }
            return next()
          },
        ],
      })
      .build()

    expect((await api.fetch(new Request("http://local/m/x"))).status).toBe(200)
    expect(order).toEqual(["app", "mount"])
    const blocked = new Request("http://local/m/x", { headers: { "x-block": "1" } })
    expect((await api.fetch(blocked)).status).toBe(403)
  })

  test("responses get the security headers and lose a server header", async () => {
    const api = new Bunny()
      .mount("/m", () => new Response("hi", { headers: { server: "inner/1.0", "x-inner": "1" } }))
      .build()

    const res = await api.fetch(new Request("http://local/m"))
    expect(res.headers.get("x-inner")).toBe("1")
    expect(res.headers.get("server")).toBeNull()
    expect(res.headers.get("x-content-type-options")).toBe("nosniff")
  })

  test("the handler does not get the client's forwarding headers", async () => {
    const spoofed = {
      "x-forwarded-for": "6.6.6.6",
      "x-real-ip": "6.6.6.6",
      forwarded: "for=6.6.6.6",
    }
    const api = new Bunny()
      .mount("/safe", echo)
      .mount("/kept-path", echo, { stripPrefix: false })
      .mount("/trusting", echo, { trustForwardedHeaders: true })
      .build()
    const seen = async (path: string, ip?: string) => {
      const req = new Request(`http://local${path}`, { headers: spoofed })
      if (ip !== undefined) setClientIp(req, ip)
      return (await (await api.fetch(req)).json()) as Record<string, string | null>
    }

    for (const path of ["/safe/x", "/kept-path/x"]) {
      expect(await seen(path)).toMatchObject({ forwardedFor: null, realIp: null, forwarded: null })
      expect(await seen(path, "203.0.113.7")).toMatchObject({
        forwardedFor: "203.0.113.7",
        realIp: null,
        forwarded: null,
      })
    }
    expect(await seen("/trusting/x")).toMatchObject({ forwardedFor: "6.6.6.6", realIp: "6.6.6.6" })
  })

  test("a bad prefix or handler fails when the route is declared", () => {
    const app = new Bunny()
    for (const prefix of ["", "api", "/a/*", "/a/:id", "/a?x", "/a#x"]) {
      expect(() => app.mount(prefix, echo)).toThrow(/mount\(\) needs/)
    }
    // @ts-expect-error not a Fetch handler
    expect(() => app.mount("/x", {})).toThrow(/mount\(\) needs a function/)
    // @ts-expect-error not a Fetch handler
    expect(() => app.mount("/x", null)).toThrow(/mount\(\) needs a function/)
    const built = new Bunny().mount("/x", echo).build()
    expect(built.routeList.every((r) => r.meta.internal === true)).toBe(true)
  })

  test("app.fetch() and .listen() answer the same", async () => {
    const api = new Bunny()
      .get("/m/own", () => "own route")
      .mount("/m", echo)
      .build()
    const base = serve(api)

    for (const [method, path] of [
      ["GET", "/m"],
      ["GET", "/m/"],
      ["GET", "/m/own"],
      ["GET", "/m/a%2Fb?q=1"],
      ["POST", "/m/submit"],
      ["DELETE", "/m/thing/1"],
      ["GET", "/mx"],
    ] as const) {
      const init = { method, ...(method === "POST" && { body: "payload" }) }
      const direct = await api.fetch(new Request(`http://local${path}`, init))
      const served = await fetch(`${base}${path}`, init)
      expect(served.status).toBe(direct.status)
      const [a, b] = [await direct.text(), await served.text()]
      if (direct.headers.get("content-type")?.includes("json")) {
        const strip = (text: string) => ({ ...JSON.parse(text), forwardedFor: null })
        expect(strip(b)).toEqual(strip(a))
      } else {
        expect(b).toBe(a)
      }
    }
    expect(await (await fetch(`${base}/m/own`)).text()).toBe("own route")
    const viaSocket = (await (
      await fetch(`${base}/m/x`, { headers: { "x-forwarded-for": "6.6.6.6" } })
    ).json()) as {
      forwardedFor: string
    }
    expect(viaSocket.forwardedFor).toMatch(/^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/)
  })
})
