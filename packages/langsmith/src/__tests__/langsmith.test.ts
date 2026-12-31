import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { Bunny } from "@bunnyts/core"
import { agentRoutes } from "@bunnyts/langchain"
import { RunnableLambda } from "@langchain/core/runnables"
import { z } from "zod"
import { langsmith } from "../index.ts"

// A stand-in for the LangSmith API: it records every request body as text.
const received: { path: string; key: string | null; body: string }[] = []
let api: ReturnType<typeof Bun.serve>

beforeAll(() => {
  api = Bun.serve({
    port: 0,
    async fetch(req) {
      const url = new URL(req.url)
      if (url.pathname === "/info") return Response.json({})
      received.push({
        path: url.pathname,
        key: req.headers.get("x-api-key"),
        body: await req.text(),
      })
      return Response.json({})
    },
  })
})
afterAll(() => api.stop(true))

const body = z.object({ question: z.string(), password: z.string().optional() })
const echo = RunnableLambda.from(async (input: { question: string }) => ({
  answer: `you asked: ${input.question}`,
}))

function appWith(config: Partial<Parameters<typeof langsmith>[0]> = {}) {
  const tracing = langsmith({
    apiKey: "ls-test-key",
    endpoint: api.url.origin,
    project: "unit",
    ...config,
  })
  const app = new Bunny()
    .use(tracing)
    .router({
      chat: agentRoutes("/chat", echo, { body, config: (args) => tracing.runConfig(args) }),
    })
    .build()
  return { app, tracing }
}

const post = (app: { fetch(req: Request): Response | Promise<Response> }, json: unknown) =>
  app.fetch(
    new Request("http://local/chat?token=in-the-query", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(json),
    }),
  )

describe("langsmith", () => {
  test("sends the run, with secret fields and secret values masked", async () => {
    received.length = 0
    const { app, tracing } = appWith({ secrets: ["sk-live-123"] })
    const res = await post(app, { question: "my key is sk-live-123", password: "hunter2" })
    expect(res.status).toBe(200)
    await tracing.flush()

    expect(received.length).toBeGreaterThan(0)
    expect(received.every((r) => r.key === "ls-test-key")).toBe(true)
    const sent = received.map((r) => r.body).join("\n")
    expect(sent).toContain("my key is [redacted]")
    expect(sent).toContain("unit")
    expect(sent).not.toContain("sk-live-123")
    expect(sent).not.toContain("hunter2")
    expect(sent).not.toContain("in-the-query")
  })

  test("content: none sends no prompt and no answer", async () => {
    received.length = 0
    const { app, tracing } = appWith({ content: "none" })
    await post(app, { question: "a private question" })
    await tracing.flush()

    expect(received.length).toBeGreaterThan(0)
    const sent = received.map((r) => r.body).join("\n")
    expect(sent).not.toContain("a private question")
    expect(sent).not.toContain("you asked")
  })

  test("sampleRate 0 sends nothing", async () => {
    received.length = 0
    const { app, tracing } = appWith({ sampleRate: 0 })
    await post(app, { question: "hello" })
    await tracing.flush()
    expect(received).toHaveLength(0)
  })

  test("dispose sends what is queued", async () => {
    received.length = 0
    const { app, tracing } = appWith()
    await post(app, { question: "before shutdown" })
    await tracing.dispose?.()
    expect(received.map((r) => r.body).join("\n")).toContain("before shutdown")
  })

  test("a run without runConfig is not traced", async () => {
    received.length = 0
    const tracing = langsmith({ apiKey: "ls-test-key", endpoint: api.url.origin })
    const app = new Bunny()
      .use(tracing)
      .router({ chat: agentRoutes("/chat", echo, { body }) })
      .build()
    await post(app, { question: "untraced" })
    await tracing.flush()
    expect(received).toHaveLength(0)
  })

  test("refuses an empty API key", () => {
    expect(() => langsmith({ apiKey: " " })).toThrow("apiKey")
  })
})
