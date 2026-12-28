/**
 * Compile-time assertions for the typed client. Checked by `bun check`, never run:
 * `*.test.ts` files are excluded from the typecheck, so type claims live here.
 */
import { created, notFound, ok, route } from "@bunnyts/core"
import type { StandardSchemaV1 } from "@bunnyts/core"
import { queryOptions } from "../tanstack-query.ts"
import { createTypedClient } from "../typed.ts"
import type { Jsonify, RouteTable } from "../typed.ts"
import type { Transport } from "../types.ts"

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
declare function assertType<_Holds extends true>(): void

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

declare const transport: Transport
declare const table: RouteTable<typeof router>
const api = createTypedClient<typeof router>(transport, table)

// Results come from the handler: a typed 2xx body, serialized as JSON. The 404 branch rejects.
assertType<Equal<Awaited<ReturnType<typeof api.health>>, { up: boolean }>>()
assertType<Equal<Awaited<ReturnType<typeof api.users.get>>, { id: string; createdAt: string }>>()
assertType<Equal<Awaited<ReturnType<typeof api.users.create>>, { id: string; name: string }>>()
// A bare Response can't be typed.
assertType<Equal<Awaited<ReturnType<typeof api.users.raw>>, unknown>>()

// Inputs come from the path and the schemas.
void api.health()
void api.users.get({ params: { id: "u_1" } })
void api.users.get({ params: { id: 9 } })
void api.users.list()
void api.users.list({ query: { tag: ["a", "b"] } })
void api.users.create({ body: { name: "Ada" } })
void api.users.whoami({ headers: { "x-tenant": "acme", "x-trace": "t1" } })

// @ts-expect-error params.id is required
void api.users.get()
// @ts-expect-error the path has no `slug` param
void api.users.get({ params: { slug: "x" } })
// @ts-expect-error the body needs a string name
void api.users.create({ body: { name: 1 } })
// @ts-expect-error the declared header is required
void api.users.whoami()
// @ts-expect-error no such route
void api.users.remove()

// Methods carry their address and fit the TanStack Query helpers.
assertType<Equal<typeof api.users.get.path, string>>()
const options = queryOptions(api.users.get, { params: { id: "u_1" } })
assertType<Equal<Awaited<ReturnType<typeof options.queryFn>>, { id: string; createdAt: string }>>()

// safe() returns the failure as a value. Its body is unknown until a declared status is checked.
async function failures(): Promise<void> {
  const result = await api.users.get.safe({ params: { id: "u_1" } })
  if (result.ok) {
    assertType<Equal<typeof result.data, { id: string; createdAt: string }>>()
    return
  }
  assertType<Equal<typeof result.error.body, unknown>>()
  assertType<Equal<typeof result.error.status, number>>()
  if (result.error.is(404)) {
    assertType<Equal<typeof result.error.status, 404>>()
    assertType<Equal<typeof result.error.body.code, string>>()
  }
  // @ts-expect-error the handler declares no 409
  result.error.is(409)

  // A route that declares no failure has no status to narrow to.
  const health = await api.health.safe()
  // @ts-expect-error nothing is declared
  if (!health.ok) health.error.is(500)

  // @ts-expect-error safe() takes the same input as the call
  void api.users.get.safe()
}
void failures

// Jsonify mirrors JSON.stringify.
assertType<
  Equal<
    Jsonify<{ at: Date; skip: () => void; list: [Date, number]; maybe?: string }>,
    { at: string; list: [string, number]; maybe?: string }
  >
>()
