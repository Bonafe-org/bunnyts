import { describe, expect, test } from "bun:test"
import { createTypedClient } from "@bunnyts/client"
import type { Transport } from "@bunnyts/client"
import { app, ok } from "@bunnyts/core"
import { TaggedHttpError, effectRoute } from "@bunnyts/effect"
import { Effect } from "effect"
import { createEffectClient } from "../index.ts"

class UserNotFound extends TaggedHttpError("UserNotFound", {
  status: 404,
  code: "user_not_found",
})<{ readonly id: string }> {}

const router = {
  users: {
    get: effectRoute
      .get("/users/:id")
      .fails(UserNotFound)
      .handle(function* ({ params }) {
        if (params.id === "missing") return yield* new UserNotFound({ id: params.id })
        return ok({ id: params.id, joined: new Date(0) })
      }),
  },
}

function inProcess(): Transport {
  const server = app({ routes: [router.users.get] })
  return {
    async request({ method, url, headers }) {
      const res = await server.fetch(new Request(`http://local${url}`, { method, headers }))
      return { status: res.status, data: await res.json(), headers: res.headers }
    },
  }
}

describe("an effectRoute server, end to end", () => {
  test("the Effect client gets the handler's result", async () => {
    const api = createEffectClient(inProcess(), router)
    expect(await Effect.runPromise(api.users.get({ params: { id: "u1" } }))).toEqual({
      id: "u1",
      joined: "1970-01-01T00:00:00.000Z",
    })
  })

  test("a failure declared with .fails() arrives with the body its type promises", async () => {
    const api = createEffectClient(inProcess(), router)

    const code = await Effect.runPromise(
      api.users
        .get({ params: { id: "missing" } })
        .pipe(
          Effect.catchTag("ApiError", (error) =>
            error.is(404)
              ? Effect.succeed(`${error.body.error.status}:${error.body.error.code}`)
              : Effect.fail(error),
          ),
        ),
    )
    expect(code).toBe("404:user_not_found")
    expect(code).toBe(`${UserNotFound.contract.status}:${UserNotFound.contract.code}`)
  })

  test("the promise client reads the same routes", async () => {
    const api = createTypedClient(inProcess(), router)
    expect((await api.users.get({ params: { id: "u2" } })).id).toBe("u2")
    await expect(api.users.get({ params: { id: "missing" } })).rejects.toMatchObject({
      status: 404,
      code: "user_not_found",
    })
  })
})
