/**
 * Ported from upstream 8add828 (e): an `EvlogError` that arrives as the cause of a generic
 * 500, as `@bunnyts/effect` and `asBunnyError()` wrap it, answers with its own status. An
 * error mapped to a `BunnyError` on purpose keeps the mapping.
 */

import { describe, expect, test } from "bun:test"
import { BunnyError, asBunnyError, bunny } from "@bunnyts/core"
import { createError } from "evlog"
// The Effect builder by path: `@bunnyts/evlog` does not depend on `@bunnyts/effect`.
import { bunnyEffect } from "../../../effect/src/index.ts"
import { evlog } from "../index.ts"

describe("an EvlogError wrapped in a generic 500", () => {
  test("answers with its own status, why and fix; an explicit mapping stays", async () => {
    const events: Record<string, unknown>[] = []
    const app = bunny()
      .use(
        evlog({
          enabled: true,
          drain: (ctx) => {
            events.push(ctx.event as Record<string, unknown>)
          },
        }),
      )
      .get("/wrapped", () => {
        throw asBunnyError(
          createError({
            status: 402,
            message: "Payment failed",
            why: "Card declined",
            fix: "Try another card",
          }),
        )
      })
      .get("/explicit", () => {
        throw new BunnyError({
          status: 418,
          code: "mapped",
          message: "Mapped explicitly",
          cause: createError({ status: 402, message: "Underlying" }),
        })
      })
      .build()

    const r1 = await app.fetch(new Request("http://localhost/wrapped"))
    expect(r1.status).toBe(402)
    const b1 = (await r1.json()) as { error: { message: string; why?: string; fix?: string } }
    expect(b1.error.message).toBe("Payment failed")
    expect(b1.error.why).toBe("Card declined")
    expect(b1.error.fix).toBe("Try another card")
    expect(events[0]?.status).toBe(402)

    const r2 = await app.fetch(new Request("http://localhost/explicit"))
    expect(r2.status).toBe(418)
    const b2 = (await r2.json()) as { error: { code: string; message: string } }
    expect(b2.error.code).toBe("mapped")
    expect(b2.error.message).toBe("Mapped explicitly")
  })
})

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
