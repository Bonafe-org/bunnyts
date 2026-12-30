/** The real `evlog()` on a `bunnyEffect()` app: typed `ctx.log`, and an `EvlogError` keeps its status. */

import { describe, expect, test } from "bun:test"
import { createError } from "evlog"
// The Effect builder by path: `@bunnyts/evlog` does not depend on `@bunnyts/effect`.
import { bunnyEffect } from "../../../effect/src/index.ts"
import { evlog } from "../index.ts"

describe("evlog() on an Effect app", () => {
  test("bunnyEffect().use(evlog()) adds ctx.log and bridges an EvlogError", async () => {
    const events: Record<string, unknown>[] = []
    const app = bunnyEffect()
      .use(
        evlog({
          enabled: true,
          drain: (ctx) => {
            events.push(ctx.event as Record<string, unknown>)
          },
        }),
      )
      .get("/ping", ({ ctx }) => {
        ctx.log.set({ seen: true })
        return { ok: true }
      })
      .get("/pay", () => {
        throw createError({ status: 402, message: "Payment failed", why: "Card declined" })
      })
      .build()

    const ping = await app.fetch(new Request("http://localhost/ping"))
    expect(ping.status).toBe(200)
    expect(events[0]?.seen).toBe(true)

    const pay = await app.fetch(new Request("http://localhost/pay"))
    expect(pay.status).toBe(402)
    const body = (await pay.json()) as { error: { message: string; why?: string } }
    expect(body.error.message).toBe("Payment failed")
    expect(body.error.why).toBe("Card declined")
  })
})
