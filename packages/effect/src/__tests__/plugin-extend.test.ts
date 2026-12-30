/**
 * Ported from upstream 8add828 (e): `bunnyEffect().use()` applies a builder extension such
 * as `evlog()`, and an `onError` mapper that throws inside an async fiber answers 500.
 */

import { describe, expect, test } from "bun:test"
import {
  type AppContext,
  BUNNY_PLUGIN_EXTEND,
  type Bunny,
  type BunnyPluginExtension,
} from "@bunnyts/core"
import { Effect } from "effect"
import { bunnyEffect } from "../index.ts"

interface FakeLogger {
  set(data: Record<string, unknown>): void
}

interface WithLog {
  readonly log: FakeLogger
}

/** An extension shaped like `evlog()`: it adds a plugin and widens `ctx`. */
function fakeEvlog<C extends AppContext>(
  recorded: Record<string, unknown>[],
): BunnyPluginExtension<Bunny<C>, Bunny<C & WithLog>> {
  const apply = (app: Bunny<C>): Bunny<C & WithLog> =>
    app.plugin({
      name: "fake-evlog",
      derive: () => ({
        log: {
          set(data: Record<string, unknown>) {
            recorded.push(data)
          },
        },
      }),
    }) as unknown as Bunny<C & WithLog>
  return Object.assign(apply, { [BUNNY_PLUGIN_EXTEND]: true as const })
}

describe("bunnyEffect().use(extension) and a mapper that throws", () => {
  test("applies a builder extension and widens ctx", async () => {
    const logged: Record<string, unknown>[] = []
    const app = bunnyEffect()
      .use(fakeEvlog(logged))
      .get("/ping", ({ ctx }) =>
        Effect.sync(() => {
          ctx.log.set({ ok: true, route: "/ping" })
          return { ok: true }
        }),
      )
      .build()

    const res = await app.fetch(new Request("http://localhost/ping"))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    expect(logged).toEqual([{ ok: true, route: "/ping" }])
  })

  test("answers 500 when onError throws inside an async fiber", async () => {
    const app = bunnyEffect({
      onError: () => {
        throw new Error("mapper exploded")
      },
    })
      .get("/boom", () =>
        Effect.gen(function* () {
          yield* Effect.sleep("1 millis")
          return yield* Effect.fail("oops")
        }),
      )
      .build()

    const res = await app.fetch(new Request("http://localhost/boom"))
    expect(res.status).toBe(500)
  })
})
