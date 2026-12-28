import { expect, test } from "bun:test"
import { Bunny, sse } from "@bunnyts/core"
import { subscribe } from "../sse.ts"

test("keep-alive comments and retry don't show up as events", async () => {
  async function* source() {
    yield { data: "one\ntwo", id: "1", retry: 1000 }
    await Bun.sleep(60)
    yield { data: "", event: "empty" }
  }
  const app = new Bunny().get("/events", () => sse(source(), { keepAliveMs: 10 }))
  const events = []
  const inProcess = ((url: string, init: RequestInit) =>
    app.fetch(new Request(url, init))) as unknown as typeof fetch
  for await (const e of subscribe("/events", { baseUrl: "http://x", fetch: inProcess }))
    events.push(e)
  expect(events).toEqual([
    { type: "message", data: "one\ntwo", id: "1" },
    { type: "empty", data: "" },
  ])
})

test("a stream can start from a body, with headers read when it starts", async () => {
  const app = new Bunny().post("/ask", ({ req, body }) =>
    sse(
      (async function* () {
        yield { data: JSON.stringify({ body, auth: req.headers.get("authorization") }) }
      })(),
    ),
  )
  const inProcess = ((url: string, init: RequestInit) =>
    app.fetch(new Request(url, init))) as unknown as typeof fetch
  let token = "one"
  const ask = async () => {
    const events = []
    for await (const e of subscribe("/ask", {
      baseUrl: "http://x",
      fetch: inProcess,
      body: { q: "hi" },
      headers: async () => ({ authorization: `Bearer ${token}` }),
    }))
      events.push(JSON.parse(e.data))
    return events
  }
  expect(await ask()).toEqual([{ body: { q: "hi" }, auth: "Bearer one" }])
  token = "two"
  expect(await ask()).toEqual([{ body: { q: "hi" }, auth: "Bearer two" }])
})
