/**
 * Ported from upstream 8add828 (c) and 3c4ca8e (a), (c), (d): what `dispose()` closes
 * before, after and instead of a boot, what `listen()` and `close()` do when called
 * again, and what `request.onError` sees when a `derive()` fails.
 */
import { afterEach, describe, expect, spyOn, test } from "bun:test"
import { BunnyError, bunny } from "../index.ts"

const LOCAL = { port: 0, hostname: "127.0.0.1", banner: false, drain: false } as const

describe("dispose() and plugins that own no boot step", () => {
  test("before any boot, it disposes them, once", async () => {
    let disposed = 0
    const app = bunny()
      .plugin({ name: "needs-boot", context: () => ({ ready: true }) })
      .plugin({
        name: "owns-a-pool",
        dispose() {
          disposed++
        },
      })
      .get("/", () => "ok")
      .build()
    await app.dispose()
    await app.dispose()
    expect(disposed).toBe(1)
  })

  test("before any boot, a plugin with a boot step is left alone", async () => {
    let disposed = 0
    const app = bunny()
      .plugin({
        name: "booted-later",
        context: () => ({ ready: true }),
        dispose() {
          disposed++
        },
      })
      .build()
    await app.dispose()
    expect(disposed).toBe(0)
  })

  test("a failed boot does not dispose them, so the next attempt still has them", async () => {
    let closed = 0
    let attempts = 0
    const app = bunny()
      .plugin({
        name: "pool",
        dispose() {
          closed++
        },
      })
      .decorate(() => {
        attempts++
        if (attempts === 1) throw new Error("transient outage")
        return { ready: true }
      })
      .get("/ping", () => "pong")
      .build()
    await expect(app.ready()).rejects.toThrow("transient outage")
    expect(closed).toBe(0)
    await app.ready()
    expect(closed).toBe(0)
    expect((await app.fetch(new Request("http://localhost/ping"))).status).toBe(200)
    await app.dispose()
    expect(closed).toBe(1)
  })

  test("after a failed boot, dispose() closes each of them once", async () => {
    let before = 0
    let after = 0
    const app = bunny()
      .plugin({
        name: "before",
        dispose() {
          before++
        },
      })
      .decorate(() => {
        throw new Error("boot failed")
      })
      .plugin({
        name: "after",
        dispose() {
          after++
        },
      })
      .build()
    await expect(app.ready()).rejects.toThrow("boot failed")
    await app.dispose()
    await app.dispose()
    expect([before, after]).toEqual([1, 1])
  })

  test("after a failed env load, dispose() still closes them", async () => {
    let disposed = 0
    const app = bunny()
      .plugin({
        name: "env",
        loadEnv() {
          throw new Error("missing env")
        },
      })
      .plugin({
        name: "owned",
        dispose() {
          disposed++
        },
      })
      .build()
    await expect(app.ready()).rejects.toThrow("missing env")
    await app.dispose()
    expect(disposed).toBe(1)
  })

  test("a failed async boot closes what it opened once, and dispose() not again", async () => {
    let db = 0
    let cache = 0
    let plugin = 0
    const app = bunny()
      .plugin({
        name: "db",
        async context() {
          await Bun.sleep(1)
          return { db: { [Symbol.asyncDispose]: async () => void db++ } }
        },
        dispose() {
          plugin++
        },
      })
      .decorate(async () => {
        await Bun.sleep(1)
        return { cache: { [Symbol.dispose]: () => void cache++ } }
      })
      .decorate(async () => {
        await Bun.sleep(1)
        throw new Error("third plugin failed")
      })
      .build()
    await expect(app.ready()).rejects.toThrow("third plugin failed")
    await app.dispose()
    expect([db, cache, plugin]).toEqual([1, 1, 1])
  })

  test("concurrent dispose() calls wait for the same teardown", async () => {
    let finished = false
    const app = bunny()
      .plugin({
        name: "slow",
        async dispose() {
          await Bun.sleep(20)
          finished = true
        },
      })
      .build()
    const first = app.dispose()
    await app.dispose()
    expect(finished).toBe(true)
    await first
  })
})

describe("ready() after dispose()", () => {
  test("refuses, and loads nothing again", async () => {
    let envRuns = 0
    let contextRuns = 0
    const app = bunny()
      .plugin({
        name: "env",
        loadEnv() {
          envRuns++
          return { env: {} }
        },
      })
      .plugin({
        name: "pool",
        context() {
          contextRuns++
          return { pool: true }
        },
      })
      .build()
    await app.dispose()
    await expect(app.ready()).rejects.toThrow("disposed")
    expect([envRuns, contextRuns]).toEqual([0, 0])
  })

  test("a request after dispose() does not boot the app either", async () => {
    let contextRuns = 0
    const errors = spyOn(console, "error").mockImplementation(() => {})
    try {
      const app = bunny()
        .decorate(() => {
          contextRuns++
          return { pool: true }
        })
        .get("/", () => "ok")
        .build()
      await app.dispose()
      const res = await app.fetch(new Request("http://localhost/"))
      expect(res.status).toBe(503)
      expect(contextRuns).toBe(0)
    } finally {
      errors.mockRestore()
    }
  })
})

describe("listen() and close(), called again", () => {
  const skip = process.env.BUNNY_SKIP_LISTEN
  delete process.env.BUNNY_SKIP_LISTEN
  afterEach(() => {
    if (skip !== undefined) process.env.BUNNY_SKIP_LISTEN = skip
  })

  const counted = () => {
    const seen = { boots: 0, disposes: 0 }
    const api = bunny()
      .decorate(() => ({
        resource: { bootId: ++seen.boots, [Symbol.dispose]: () => void seen.disposes++ },
      }))
      .get("/id", ({ ctx }) => ({ bootId: ctx.resource.bootId }))
    return { api, seen }
  }
  const bootId = async (port: number | undefined): Promise<unknown> =>
    (await fetch(`http://127.0.0.1:${port}/id`)).json()

  test("a second listen() is refused, and leaves one server", async () => {
    delete process.env.BUNNY_SKIP_LISTEN
    const { api, seen } = counted()
    api.listen(LOCAL)
    const port = api.server?.port
    try {
      expect(() => api.listen(LOCAL)).toThrow("already listening")
      expect(api.server?.port).toBe(port)
      expect(await bootId(port)).toEqual({ bootId: 1 })
    } finally {
      await api.close(false)
    }
    expect(seen.disposes).toBe(1)
    await expect(fetch(`http://127.0.0.1:${port}/id`)).rejects.toThrow()
  })

  test("listen() after close() boots a fresh app", async () => {
    delete process.env.BUNNY_SKIP_LISTEN
    const { api, seen } = counted()
    api.listen(LOCAL)
    await api.close(false)
    expect(seen.disposes).toBe(1)

    api.listen(LOCAL)
    try {
      expect(await bootId(api.server?.port)).toEqual({ bootId: 2 })
    } finally {
      await api.close(false)
    }
    expect(seen.disposes).toBe(2)
  })

  test("concurrent close() calls wait for the same shutdown", async () => {
    delete process.env.BUNNY_SKIP_LISTEN
    let finished = false
    const api = bunny()
      .plugin({
        name: "slow",
        async dispose() {
          await Bun.sleep(20)
          finished = true
        },
      })
      .get("/", () => "ok")
    api.listen(LOCAL)
    const first = api.close(false)
    await api.close(false)
    expect(finished).toBe(true)
    await first
  })

  test("a port that cannot be bound after an async boot is a startup failure", async () => {
    delete process.env.BUNNY_SKIP_LISTEN
    const taken = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response("x") })
    const exit = spyOn(process, "exit").mockImplementation((() => undefined) as never)
    const errors = spyOn(console, "error").mockImplementation(() => {})
    let disposed = 0
    const api = bunny()
      .decorate(async () => {
        await Bun.sleep(1)
        return { resource: { [Symbol.dispose]: () => void disposed++ } }
      })
      .get("/", () => "ok")
    try {
      api.listen({ ...LOCAL, port: taken.port })
      for (let i = 0; i < 100 && exit.mock.calls.length === 0; i++) await Bun.sleep(5)
      expect(exit.mock.calls).toEqual([[1]])
      expect(String(errors.mock.calls[0]?.[0])).toContain("startup failed")
      expect(disposed).toBe(1)
      expect(api.server).toBeUndefined()
    } finally {
      exit.mockRestore()
      errors.mockRestore()
      await api.close(false)
      await taken.stop(true)
    }
  })
})

describe("a derive() that fails", () => {
  test("leaves what earlier ones added for request.onError", async () => {
    const seen: unknown[] = []
    const app = bunny()
      .derive(() => ({ traceId: "trace-123" }))
      .derive(async () => {
        await Bun.sleep(1)
        throw new BunnyError({ status: 401, code: "unauthorized", message: "bad token" })
      })
      .plugin({
        name: "reporter",
        reportsErrors: true,
        request: {
          onError({ ctx }) {
            seen.push((ctx as { traceId?: string }).traceId)
          },
        },
      })
      .get("/me", () => "ok")
      .build()
    const res = await app.fetch(new Request("http://localhost/me"))
    expect(res.status).toBe(401)
    expect(seen).toEqual(["trace-123"])
  })
})
