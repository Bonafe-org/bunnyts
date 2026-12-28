/**
 * The example against a real model, on a local Ollama server. Skipped unless a model is named:
 *
 *   AGENT_LIVE_OLLAMA_MODEL=qwen3:4b-instruct bun test test/live.test.ts
 *
 * A real model words its answers as it likes, so these check what it did (the tool it called,
 * the tokens it reported, the events it sent), not what it said.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { subscribe } from "@bunnyts/client"
import { ChatOllama } from "@langchain/ollama"
import { buildApp } from "../src/app.ts"

const MODEL = process.env.AGENT_LIVE_OLLAMA_MODEL
const live = describe.skipIf(!MODEL)

/** The signal of each HTTP request the model's client made to Ollama. */
const modelCalls: AbortSignal[] = []
const spied: typeof fetch = Object.assign(
  (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    if (init?.signal) modelCalls.push(init.signal)
    return fetch(input, init)
  },
  { preconnect: fetch.preconnect },
)

const model = () =>
  new ChatOllama({
    model: MODEL ?? "",
    temperature: 0,
    fetch: spied,
    ...(process.env.OLLAMA_HOST && { baseUrl: process.env.OLLAMA_HOST }),
  })

// Loading a model from disk can take longer than the example's one-minute limit on a run.
beforeAll(async () => {
  if (MODEL) await model().invoke("Reply with the single word: ok")
}, 600_000)

const app = buildApp({ model: model() })
const server = Bun.serve({ port: 0, idleTimeout: 120, fetch: app.fetch })
afterAll(async () => {
  await server.stop(true)
  app.close()
})

async function call(method: string, path: string, user: string, body?: unknown) {
  const res = await app.fetch(
    new Request(`http://local${path}`, {
      method,
      headers: {
        authorization: `Bearer ${user}`,
        ...(body !== undefined && { "content-type": "application/json" }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    }),
  )
  return { status: res.status, text: await res.text() }
}

live("agent example, with a real model", () => {
  test("the model calls the route tool and reads the caller's order", async () => {
    const run = await call("POST", "/support/threads/live1/runs", "ada", {
      input: { message: "Use the orders_get tool to tell me what item is in order A-1001." },
    })
    expect(run.status).toBe(200)
    // The item's name is only in the route's answer, so the tool ran as this user.
    expect(run.text).toContain("Keyboard")
  }, 180_000)

  test("another user's call of the same tool gets the route's 404", async () => {
    const run = await call("POST", "/support/threads/live1/runs", "bob", {
      input: { message: "Use the orders_get tool to tell me what item is in order A-1001." },
    })
    expect(run.status).toBe(200)
    expect(run.text).not.toContain("Keyboard")
  }, 180_000)

  test("a stream sends updates, then the tokens the model reported", async () => {
    const events: string[] = []
    let total = 0
    for await (const event of subscribe(`${server.url.origin}/support/threads/live2/runs/stream`, {
      headers: { authorization: "Bearer ada" },
      body: { input: { message: "Say hello in five words." } },
    })) {
      events.push(event.type)
      if (event.type === "end") {
        total = (JSON.parse(event.data) as { usage: { total: { totalTokens: number } } }).usage
          .total.totalTokens
      }
    }
    expect(events).toContain("updates")
    expect(events.at(-1)).toBe("end")
    expect(total).toBeGreaterThan(0)
  }, 180_000)

  test("a refund the model asks for waits, then happens once approved", async () => {
    const asked = await call("POST", "/support/threads/live3/runs", "ada", {
      input: { message: "Refund order A-1001 now with the refund_order tool." },
    })
    expect(asked.status).toBe(200)
    const waiting = await call("GET", "/support/threads/live3/state", "ada")
    expect(waiting.text).toContain("Refund order A-1001?")
    expect((await call("GET", "/orders/A-1001", "ada")).text).toContain('"refunded":false')

    const done = await call("POST", "/support/threads/live3/runs", "ada", {
      resume: { approved: true },
    })
    expect(done.status).toBe(200)
    expect((await call("GET", "/orders/A-1001", "ada")).text).toContain('"refunded":true')
  }, 240_000)

  test("a client that leaves aborts the request to the model", async () => {
    const leave = new AbortController()
    let events = 0
    try {
      for await (const event of subscribe(
        `${server.url.origin}/support/threads/live4/runs/stream`,
        {
          headers: { authorization: "Bearer ada" },
          body: { input: { message: "Count from 1 to 400, one number per line." } },
          signal: leave.signal,
        },
      )) {
        expect(event.type).not.toBe("end")
        if (++events === 5) leave.abort()
      }
    } catch {
      // Leaving ends the read with an abort.
    }
    expect(events).toBe(5)
    // The server notices the closed connection a moment later.
    const deadline = Date.now() + 10_000
    while (!modelCalls.at(-1)?.aborted && Date.now() < deadline) await Bun.sleep(50)
    expect(modelCalls.at(-1)?.aborted).toBe(true)
  }, 240_000)

  test("the tokens a real model reports are charged to the user's budget", async () => {
    const small = buildApp({ model: model(), tokensPerMinute: 20 })
    try {
      const send = () =>
        small.fetch(
          new Request("http://local/support/threads/live6/runs", {
            method: "POST",
            headers: { authorization: "Bearer ada", "content-type": "application/json" },
            body: JSON.stringify({ input: { message: "Reply with the single word: ok" } }),
          }),
        )
      expect((await send()).status).toBe(200)
      expect((await send()).status).toBe(429)
    } finally {
      small.close()
    }
  }, 180_000)
})
