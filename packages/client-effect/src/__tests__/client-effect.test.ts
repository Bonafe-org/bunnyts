import { describe, expect, test } from "bun:test"
import { toRouteTable } from "@bunnyts/client"
import type { Transport } from "@bunnyts/client"
import { app, created, notFound, ok, route } from "@bunnyts/core"
import type { Route, StandardSchemaV1 } from "@bunnyts/core"
import { Effect, Exit, Fiber } from "effect"
import { ApiError, TransportError, createEffectClient } from "../index.ts"

/** A schema that trusts its input: these tests are about the client, not validation. */
function trusted<T>(): StandardSchemaV1<T, T> {
  return {
    "~standard": { version: 1, vendor: "test", validate: (value) => ({ value: value as T }) },
  }
}

const router = {
  users: {
    get: route.get("/users/:id").handle(({ params }) => {
      if (params.id === "missing") return notFound({ code: "user_not_found", id: params.id })
      return ok({ id: params.id, name: "Ada" })
    }),
    create: route
      .post("/users")
      .body(trusted<{ name: string }>())
      .handle(({ body }) => created({ id: "u1", name: body.name })),
  },
}

const routes: Route[] = Object.values(router.users)

function inProcess(seen: { calls: number } = { calls: 0 }): Transport {
  const server = app({ routes })
  return {
    async request({ method, url, body, headers }) {
      seen.calls++
      const res = await server.fetch(
        new Request(`http://local${url}`, {
          method,
          ...(body !== undefined && { body: JSON.stringify(body) }),
          headers: { "content-type": "application/json", ...headers },
        }),
      )
      return { status: res.status, data: await res.json(), headers: res.headers }
    },
  }
}

describe("createEffectClient", () => {
  test("a call is an Effect that succeeds with the route's JSON", async () => {
    const api = createEffectClient(inProcess(), router)

    expect(await Effect.runPromise(api.users.get({ params: { id: "u7" } }))).toEqual({
      id: "u7",
      name: "Ada",
    })
    expect(await Effect.runPromise(api.users.create({ body: { name: "Grace" } }))).toEqual({
      id: "u1",
      name: "Grace",
    })
    expect(api.users.get.method).toBe("GET")
    expect(api.users.get.path).toBe("/users/:id")
  })

  test("nothing is sent until the Effect runs", async () => {
    const seen = { calls: 0 }
    const api = createEffectClient(inProcess(seen), router)

    const call = api.users.get({ params: { id: "u1" } })
    expect(seen.calls).toBe(0)
    await Effect.runPromise(call)
    await Effect.runPromise(call)
    expect(seen.calls).toBe(2)
  })

  test("a declared failure is an ApiError whose body narrows by status", async () => {
    const api = createEffectClient(inProcess(), router)

    const recovered = api.users
      .get({ params: { id: "missing" } })
      .pipe(
        Effect.catchTag("ApiError", (error) =>
          error.is(404)
            ? Effect.succeed(`${error.body.code}:${error.body.id}`)
            : Effect.fail(error),
        ),
      )
    expect(await Effect.runPromise(recovered)).toBe("user_not_found:missing")

    const exit = await Effect.runPromiseExit(api.users.get({ params: { id: "missing" } }))
    expect(Exit.isFailure(exit)).toBe(true)
    const error = await Effect.runPromise(Effect.flip(api.users.get({ params: { id: "missing" } })))
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ _tag: "ApiError", status: 404, code: "user_not_found" })
  })

  test("a status the handler does not declare is still an ApiError", async () => {
    const transport: Transport = {
      request: async () => ({
        status: 503,
        data: { error: { code: "unavailable", message: "Try later." } },
        headers: new Headers(),
      }),
    }
    const api = createEffectClient<typeof router>(transport, toRouteTable(router))

    const error = await Effect.runPromise(Effect.flip(api.users.get({ params: { id: "u1" } })))
    expect(error).toMatchObject({
      _tag: "ApiError",
      status: 503,
      code: "unavailable",
      message: "Try later.",
    })
  })

  test("a transport that throws fails with TransportError, keeping the cause", async () => {
    const boom = new Error("socket closed")
    const api = createEffectClient<typeof router>(
      { request: () => Promise.reject(boom) },
      toRouteTable(router),
    )

    const error = await Effect.runPromise(Effect.flip(api.users.get({ params: { id: "u1" } })))
    expect(error).toBeInstanceOf(TransportError)
    expect(error.cause).toBe(boom)
  })

  test("interrupting the Effect aborts the request", async () => {
    let aborted = false
    const transport: Transport = {
      request: ({ signal }) =>
        new Promise((_, reject) => {
          signal?.addEventListener("abort", () => {
            aborted = true
            reject(new Error("aborted"))
          })
        }),
    }
    const api = createEffectClient<typeof router>(transport, toRouteTable(router))

    await Effect.runPromise(
      Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(api.users.get({ params: { id: "u1" } }))
        yield* Effect.sleep("10 millis")
        yield* Fiber.interrupt(fiber)
      }),
    )
    expect(aborted).toBe(true)
  })

  test("Effect combinators apply: a retry repeats the request", async () => {
    let calls = 0
    const transport: Transport = {
      request: async () => {
        calls++
        return calls < 3
          ? { status: 503, data: { code: "unavailable" }, headers: new Headers() }
          : { status: 200, data: { id: "u1", name: "Ada" }, headers: new Headers() }
      },
    }
    const api = createEffectClient<typeof router>(transport, toRouteTable(router))

    const user = await Effect.runPromise(
      api.users.get({ params: { id: "u1" } }).pipe(Effect.retry({ times: 2 })),
    )
    expect(user).toEqual({ id: "u1", name: "Ada" })
    expect(calls).toBe(3)
  })
})
