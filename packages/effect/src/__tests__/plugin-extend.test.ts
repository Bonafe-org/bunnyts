/** `EffectBunny.use()` with a context extension, and an `onError` that throws inside a fiber. */

import { describe, expect, test } from "bun:test"
import { type AppContext, BUNNY_PLUGIN_EXTEND, type Bunny } from "@bunnyts/core"
import { Effect } from "effect"
import { bunnyEffect } from "../index.ts"

interface FakeLogger {
  set(data: Record<string, unknown>): void
}

interface FakeLogExtension {
  <C extends AppContext>(app: Bunny<C>): Bunny<C & { readonly log: FakeLogger }>
  readonly [BUNNY_PLUGIN_EXTEND]: true
}

function fakeLog(recorded: Record<string, unknown>[]): FakeLogExtension {
  const apply = <C extends AppContext>(app: Bunny<C>): Bunny<C & { readonly log: FakeLogger }> => {
    app.plugin({
      name: "fake-log",
      derive: () => ({
        log: {
          set(data: Record<string, unknown>) {
            recorded.push(data)
          },
        },
      }),
    })
    return app as unknown as Bunny<C & { readonly log: FakeLogger }>
  }
  return Object.assign(apply, { [BUNNY_PLUGIN_EXTEND]: true as const })
}

describe("EffectBunny.use(extension)", () => {
  test("applies a context extension instead of running it as middleware", async () => {
    const logged: Record<string, unknown>[] = []
    const app = bunnyEffect()
      .use(fakeLog(logged))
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

  test("answers 500 when onError throws after an asynchronous step", async () => {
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

    const res = await Promise.race([
      app.fetch(new Request("http://localhost/boom")),
      Bun.sleep(1500).then(() => null),
    ])
    expect(res?.status).toBe(500)
  })
})
