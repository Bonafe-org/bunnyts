import { describe, expect, test } from "bun:test"
import { app, created, notFound, ok, route } from "@bunnyts/core"
import type { Route, StandardSchemaV1 } from "@bunnyts/core"
import { queryOptions } from "../tanstack-query.ts"
import { createTypedClient, toRouteTable } from "../typed.ts"
import type { Transport } from "../types.ts"

/** A schema that trusts its input: these tests are about the types, not validation. */
function trusted<T>(): StandardSchemaV1<T, T> {
  return {
    "~standard": { version: 1, vendor: "test", validate: (value) => ({ value: value as T }) },
  }
}

const router = {
  health: route.get("/health").handle(() => ok({ up: true })),
  users: {
    get: route.get("/users/:id").handle(({ params }) => {
      if (params.id === "missing") return notFound({ code: "user_not_found" })
      return ok({ id: params.id, createdAt: new Date(0) })
    }),
    list: route
      .get("/users")
      .query(trusted<{ tag?: string | string[] }>())
      .handle(({ query }) => ok({ tags: [query.tag ?? []].flat() })),
    create: route
      .post("/users")
      .body(trusted<{ name: string }>())
      .handle(({ body }) => created({ id: "u1", name: body.name })),
    whoami: route
      .get("/whoami")
      .headers(trusted<{ "x-tenant": string }>())
      .handle(({ headers, req }) =>
        ok({ tenant: headers["x-tenant"], trace: req.headers.get("x-trace") }),
      ),
    raw: route.get("/raw").handle(() => new Response("plain")),
  },
  admin: {
    purge: route
      .post("/admin/purge")
      .meta({ internal: true })
      .handle(() => ok({ purged: true })),
  },
}

const routes: Route[] = [router.health, ...Object.values(router.users), router.admin.purge]

function inProcess(seen: { url?: string } = {}): Transport {
  const server = app({ routes })
  return {
    async request({ method, url, body, headers }) {
      seen.url = url
      const res = await server.fetch(
        new Request(`http://local${url}`, {
          method,
          ...(body !== undefined && { body: JSON.stringify(body) }),
          headers: { "content-type": "application/json", ...headers },
        }),
      )
      const json = (res.headers.get("content-type") ?? "").includes("application/json")
      return {
        status: res.status,
        data: json ? await res.json() : await res.text(),
        headers: res.headers,
      }
    },
  }
}

describe("createTypedClient", () => {
  test("calls each route of the router and returns its JSON", async () => {
    const api = createTypedClient(inProcess(), router)

    expect(await api.health()).toEqual({ up: true })
    expect(await api.users.get({ params: { id: 9 } })).toEqual({
      id: "9",
      createdAt: "1970-01-01T00:00:00.000Z",
    })
    expect(await api.users.create({ body: { name: "Ada" } })).toEqual({ id: "u1", name: "Ada" })
    expect(await api.users.raw()).toBe("plain")
    expect(api.users.get.method).toBe("GET")
    expect(api.users.get.path).toBe("/users/:id")
  })

  test("sends query lists, declared headers and extra headers", async () => {
    const seen: { url?: string } = {}
    const api = createTypedClient(inProcess(seen), router)

    expect(await api.users.list({ query: { tag: ["a", "b"] } })).toEqual({ tags: ["a", "b"] })
    expect(seen.url).toBe("/users?tag=a&tag=b")
    expect(await api.users.list()).toEqual({ tags: [] })

    expect(
      await api.users.whoami({ headers: { "x-tenant": "acme", "x-trace": "t1", skip: undefined } }),
    ).toEqual({ tenant: "acme", trace: "t1" })
  })

  test("rejects with the server's error for a non-2xx response", async () => {
    const api = createTypedClient(inProcess(), router)
    await expect(api.users.get({ params: { id: "missing" } })).rejects.toMatchObject({
      status: 404,
      code: "user_not_found",
    })
  })

  test("works from a route table that carries no server code", async () => {
    const table = toRouteTable(router)
    const wire = JSON.parse(JSON.stringify(table)) as typeof table

    expect(wire).toEqual({
      health: { method: "GET", path: "/health" },
      users: {
        get: { method: "GET", path: "/users/:id" },
        list: { method: "GET", path: "/users" },
        create: { method: "POST", path: "/users" },
        whoami: { method: "GET", path: "/whoami" },
        raw: { method: "GET", path: "/raw" },
      },
      // The internal route is not described to clients.
      admin: {},
    } as unknown as typeof table)

    const api = createTypedClient<typeof router>(inProcess(), wire)
    expect((await api.users.get({ params: { id: "7" } })).id).toBe("7")
    expect(api.admin.purge).toBeUndefined()
  })

  test("a __proto__ key in a parsed table can't reach Object.prototype", () => {
    const wire = JSON.parse('{"__proto__":{"polluted":{"method":"GET","path":"/x"}}}')
    const api = createTypedClient<Record<string, never>>(inProcess(), wire)
    expect(Object.getPrototypeOf(api)).toBeNull()
    expect(({} as { polluted?: unknown }).polluted).toBeUndefined()
  })

  test("methods plug into the TanStack Query helpers", async () => {
    const api = createTypedClient(inProcess(), router)
    const options = queryOptions(api.users.get, { params: { id: "3" } })
    expect(options.queryKey).toEqual(["bunny", "GET", "/users/:id", { params: { id: "3" } }])
    expect((await options.queryFn()).id).toBe("3")
  })
})
