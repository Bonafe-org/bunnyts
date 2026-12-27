import { describe, expect, test } from "bun:test"
import { Bunny, BunnyError, app, ok, route } from "@bunnyts/core"
import { Effect, Schedule } from "effect"
import {
  TaggedHttpError,
  bunnyEffect,
  effectMiddleware,
  effectRoute,
  routePolicy,
} from "../index.ts"

class UpstreamDown extends TaggedHttpError("UpstreamDown", { status: 503 }) {}
class NotFound extends TaggedHttpError("NotFound", { status: 404 }) {}

const quickly = Schedule.spaced("1 millis")
const get = (server: { fetch(req: Request): Response | Promise<Response> }, path = "/x") =>
  server.fetch(new Request(`http://local${path}`))

/** A handler that fails until its `succeedOn`-th run. */
function flaky(succeedOn: number, failure: () => unknown = () => new UpstreamDown()) {
  const state = { runs: 0 }
  const handler = () =>
    Effect.suspend(() => {
      state.runs++
      return state.runs >= succeedOn
        ? Effect.succeed(ok({ runs: state.runs }))
        : Effect.fail(failure())
    })
  return { state, handler }
}

describe("routePolicy retry", () => {
  test("runs a failing GET again until it succeeds", async () => {
    const { state, handler } = flaky(3)
    const server = app({
      routes: [
        effectRoute
          .get("/x")
          .use(routePolicy({ retry: quickly }))
          .handle(handler),
      ],
    })

    const res = await get(server)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ runs: 3 })
    expect(state.runs).toBe(3)
  })

  test("stops after 3 retries by default, even on a schedule that never ends", async () => {
    const { state, handler } = flaky(Number.POSITIVE_INFINITY)
    const server = app({
      routes: [
        effectRoute
          .get("/x")
          .use(routePolicy({ retry: Schedule.forever }))
          .handle(handler),
      ],
    })

    expect((await get(server)).status).toBe(503)
    expect(state.runs).toBe(4)
  })

  test("times sets the cap, and the schedule can end sooner", async () => {
    const capped = flaky(Number.POSITIVE_INFINITY)
    const bySchedule = flaky(Number.POSITIVE_INFINITY)
    const server = app({
      routes: [
        effectRoute
          .get("/capped")
          .use(routePolicy({ retry: { schedule: quickly, times: 1 } }))
          .handle(capped.handler),
        effectRoute
          .get("/schedule")
          .use(routePolicy({ retry: { schedule: Schedule.recurs(2), times: 10 } }))
          .handle(bySchedule.handler),
      ],
    })

    await get(server, "/capped")
    await get(server, "/schedule")
    expect(capped.state.runs).toBe(2)
    expect(bySchedule.state.runs).toBe(3)
  })

  test("a failure that states a status below 500 is not retried", async () => {
    const tagged = flaky(Number.POSITIVE_INFINITY, () => new NotFound())
    const thrown = flaky(
      Number.POSITIVE_INFINITY,
      () => new BunnyError({ status: 409, message: "taken" }),
    )
    const server = app({
      routes: [
        effectRoute
          .get("/tagged")
          .use(routePolicy({ retry: quickly }))
          .handle(tagged.handler),
        effectRoute
          .get("/thrown")
          .use(routePolicy({ retry: quickly }))
          .handle(thrown.handler),
      ],
    })

    expect((await get(server, "/tagged")).status).toBe(404)
    expect((await get(server, "/thrown")).status).toBe(409)
    expect(tagged.state.runs).toBe(1)
    expect(thrown.state.runs).toBe(1)
  })

  test("while decides which failures are retried", async () => {
    const { state, handler } = flaky(Number.POSITIVE_INFINITY, () => new NotFound())
    const server = app({
      routes: [
        effectRoute
          .get("/x")
          .use(routePolicy({ retry: { schedule: quickly, while: (e) => e instanceof NotFound } }))
          .handle(handler),
      ],
    })

    await get(server)
    expect(state.runs).toBe(4)
  })

  test("a response the handler returns is a success, whatever its status", async () => {
    const state = { runs: 0 }
    const server = app({
      routes: [
        effectRoute
          .get("/x")
          .use(routePolicy({ retry: quickly }))
          .handle(() =>
            Effect.sync(() => {
              state.runs++
              return new Response("busy", { status: 503 })
            }),
          ),
      ],
    })

    expect((await get(server)).status).toBe(503)
    expect(state.runs).toBe(1)
  })

  test("a POST is not retried unless its method is listed", async () => {
    const byDefault = flaky(2)
    const listed = flaky(2)
    const server = app({
      routes: [
        effectRoute
          .post("/default")
          .use(routePolicy({ retry: quickly }))
          .handle(byDefault.handler),
        effectRoute
          .post("/listed")
          .use(routePolicy({ retry: { schedule: quickly, methods: ["post"] } }))
          .handle(listed.handler),
      ],
    })
    const post = (path: string) =>
      server.fetch(new Request(`http://local${path}`, { method: "POST" }))

    expect((await post("/default")).status).toBe(503)
    expect(byDefault.state.runs).toBe(1)
    expect((await post("/listed")).status).toBe(200)
    expect(listed.state.runs).toBe(2)
  })

  test("what is registered after the policy runs again on every attempt", async () => {
    const { handler } = flaky(3)
    const seen = { inner: 0, outer: 0 }
    const count = (key: "inner" | "outer") =>
      effectMiddleware(({ next }) =>
        Effect.suspend(() => {
          seen[key]++
          return next()
        }),
      )
    const server = bunnyEffect()
      .use(count("outer"))
      .get("/x", { use: [routePolicy({ retry: quickly }), count("inner")] }, handler)

    expect((await get(server)).status).toBe(200)
    expect(seen).toEqual({ outer: 1, inner: 3 })
  })

  test("covers every route when registered on the app", async () => {
    const first = flaky(2)
    const second = flaky(2)
    const server = bunnyEffect()
      .use(routePolicy({ retry: quickly }))
      .get("/first", first.handler)
      .get("/second", second.handler)

    expect((await get(server, "/first")).status).toBe(200)
    expect((await get(server, "/second")).status).toBe(200)
  })

  test("retries a plain route whose handler throws", async () => {
    const state = { runs: 0 }
    const server = new Bunny().use(
      route
        .get("/x")
        .use(routePolicy({ retry: quickly }))
        .handle(() => {
          state.runs++
          if (state.runs < 2) throw new Error("flaky")
          return ok({ runs: state.runs })
        }),
    )

    expect((await get(server)).status).toBe(200)
    expect(state.runs).toBe(2)
  })
})

describe("routePolicy time limits", () => {
  test("attemptTimeout interrupts a slow attempt, and the next one can succeed", async () => {
    const state = { runs: 0, interrupted: 0 }
    const server = app({
      routes: [
        effectRoute
          .get("/x")
          .use(routePolicy({ retry: quickly, attemptTimeout: "20 millis" }))
          .handle(() =>
            Effect.suspend(() => {
              state.runs++
              if (state.runs > 1) return Effect.succeed(ok({ runs: state.runs }))
              return Effect.never.pipe(
                Effect.onInterrupt(() => Effect.sync(() => void state.interrupted++)),
              )
            }),
          ),
      ],
    })

    const res = await get(server)
    expect(res.status).toBe(200)
    expect(state).toEqual({ runs: 2, interrupted: 1 })
  })

  test("timeout bounds the whole request, retries included, and answers 504", async () => {
    const { state, handler } = flaky(Number.POSITIVE_INFINITY)
    const server = app({
      routes: [
        effectRoute
          .get("/x")
          .use(
            routePolicy({
              retry: { schedule: Schedule.spaced("25 millis"), times: 100 },
              timeout: "60 millis",
            }),
          )
          .handle(handler),
      ],
    })

    const started = performance.now()
    const res = await get(server)
    expect(res.status).toBe(504)
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("request_timeout")
    expect(performance.now() - started).toBeLessThan(1000)
    expect(state.runs).toBeLessThan(10)
  })

  test("without retry, attemptTimeout alone ends a slow handler with a 504", async () => {
    const server = app({
      routes: [
        effectRoute
          .get("/x")
          .use(routePolicy({ attemptTimeout: "10 millis" }))
          .handle(() => Effect.never),
      ],
    })

    expect((await get(server)).status).toBe(504)
  })
})

describe("routePolicy options", () => {
  test("bad options fail when the policy is created", () => {
    expect(() => routePolicy({ retry: { schedule: quickly, times: -1 } })).toThrow("retry.times")
    expect(() => routePolicy({ retry: { schedule: quickly, times: 1.5 } })).toThrow("retry.times")
    expect(() => routePolicy({ timeout: 0 })).toThrow("timeout must be")
    expect(() => routePolicy({ attemptTimeout: "Infinity" })).toThrow("attemptTimeout must be")
    expect(() => routePolicy({ timeout: -5 })).toThrow("timeout")
  })

  test("times: 0 turns retries off", async () => {
    const { state, handler } = flaky(2)
    const server = app({
      routes: [
        effectRoute
          .get("/x")
          .use(routePolicy({ retry: { schedule: quickly, times: 0 } }))
          .handle(handler),
      ],
    })

    expect((await get(server)).status).toBe(503)
    expect(state.runs).toBe(1)
  })
})
