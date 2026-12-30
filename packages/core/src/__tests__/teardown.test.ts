/** `dispose()` and `close()` called while one runs, a failed bind, and a cancelled `limitBody()`. */

import { beforeEach, describe, expect, spyOn, test } from "bun:test"
import { bunny, limitBody } from "../index.ts"

const LOCAL = { port: 0, hostname: "127.0.0.1", banner: false, drain: false } as const

describe("dispose() called again", () => {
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
  beforeEach(() => {
    delete process.env.BUNNY_SKIP_LISTEN
  })

  test("concurrent close() calls wait for the same shutdown", async () => {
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

  test("close() after a listen() made while closing stops the new server too", async () => {
    let disposed = 0
    const api = bunny()
      .plugin({
        name: "slow",
        async dispose() {
          await Bun.sleep(20)
          disposed++
        },
      })
      .get("/", () => "ok")
    api.listen(LOCAL)
    const first = api.close(false)
    api.listen(LOCAL)
    const port = api.server?.port
    await api.close(false)
    expect(disposed).toBe(2)
    expect(api.server).toBeUndefined()
    await expect(fetch(`http://127.0.0.1:${port}/`)).rejects.toThrow()
    await first
  })

  test("a port that cannot be bound after an async boot is a startup failure", async () => {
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

describe("limitBody()", () => {
  test("cancelling the limited body cancels the source", async () => {
    let reason: unknown
    const source = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(new Uint8Array(8))
      },
      cancel(why) {
        reason = why
      },
    })
    const reader = limitBody(source, 1024).getReader()
    await reader.read()
    await reader.cancel("client went away")
    expect(reason).toBe("client went away")
  })
})
