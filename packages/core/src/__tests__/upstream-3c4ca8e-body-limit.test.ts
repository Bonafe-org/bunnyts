/**
 * Ported from upstream 8add828 (b) and 3c4ca8e (b): a `rawBody` route reads the body
 * only when its handler does, and a body over the limit answers 413 without waiting
 * for the source to finish cancelling.
 */
import { describe, expect, test } from "bun:test"
import { type BunnyError, bunny, limitBody, ok, readBytesBody } from "../index.ts"

/** Rejects when `work` has not settled within half a second. */
function soon<T>(work: Promise<T>): Promise<T> {
  return Promise.race([
    work,
    Bun.sleep(500).then(() => {
      throw new Error("still waiting")
    }),
  ])
}

const upload = (body: ReadableStream<Uint8Array>): Request =>
  new Request("http://localhost/upload", { method: "POST", body })

describe("a rawBody route", () => {
  test("pulls nothing from the body when the handler does not read it", async () => {
    let pulled = 0
    const app = bunny()
      .post("/upload", { rawBody: true, bodyLimitBytes: 1024 }, () => {
        return new Response("Unauthorized", { status: 401 })
      })
      .build()
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          pulled++
          controller.enqueue(new Uint8Array(64))
          controller.close()
        },
      },
      { highWaterMark: 0 },
    )
    const res = await app.fetch(upload(body))
    expect(res.status).toBe(401)
    expect(pulled).toBe(0)
  })

  test("stops at the chunk that passes the limit, and cancels the source", async () => {
    let cancelled = false
    let chunks = 0
    const app = bunny()
      .post("/upload", { rawBody: true, bodyLimitBytes: 100 }, async ({ req }) =>
        ok({ length: (await req.text()).length }),
      )
      .build()
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          chunks++
          controller.enqueue(new Uint8Array(64).fill(65))
          if (chunks >= 5) controller.close()
        },
        cancel() {
          cancelled = true
        },
      },
      { highWaterMark: 0 },
    )
    const res = await app.fetch(upload(body))
    expect(res.status).toBe(413)
    expect(cancelled).toBe(true)
    expect(chunks).toBe(2)
  })

  test("still gives the handler a body within the limit, whole", async () => {
    const app = bunny()
      .post("/upload", { rawBody: true, bodyLimitBytes: 1024 }, async ({ req }) =>
        ok({ text: await req.text() }),
      )
      .build()
    const parts = ["he", "", "llo ", "world"]
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        const part = parts.shift()
        if (part === undefined) controller.close()
        else controller.enqueue(new TextEncoder().encode(part))
      },
    })
    const res = await app.fetch(upload(body))
    expect(await res.json()).toEqual({ text: "hello world" })
  })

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

describe("a source whose cancel() never settles", () => {
  const hanging = (bytes: number, onCancel?: () => void) =>
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(bytes))
      },
      cancel() {
        onCancel?.()
        return new Promise<void>(() => {})
      },
    })

  test("limitBody() still fails the read with 413", async () => {
    const failure = await soon(limitBody(hanging(2), 1).getReader().read()).catch(
      (error: unknown) => error,
    )
    expect((failure as BunnyError).status).toBe(413)
  })

  test("readBytesBody() still rejects with 413", async () => {
    let cancelled = false
    const req = upload(hanging(8, () => void (cancelled = true)))
    const failure = await soon(readBytesBody(req, { maxBytes: 4 })).catch((error: unknown) => error)
    expect((failure as BunnyError).status).toBe(413)
    expect(cancelled).toBe(true)
  })

  test("a rawBody route still answers 413", async () => {
    const app = bunny()
      .post("/upload", { rawBody: true, bodyLimitBytes: 4 }, async ({ req }) =>
        ok(await req.text()),
      )
      .build()
    const res = await soon(Promise.resolve(app.fetch(upload(hanging(8)))))
    expect(res.status).toBe(413)
  })
})
