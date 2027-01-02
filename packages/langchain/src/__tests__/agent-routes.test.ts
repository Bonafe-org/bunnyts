/** `agentRoutes` over a real socket, with LangChain's own fake models. */

import { afterAll, describe, expect, spyOn, test } from "bun:test"
import { subscribe } from "@bunnyts/client"
import { Bunny, BunnyError } from "@bunnyts/core"
import { AIMessage, HumanMessage } from "@langchain/core/messages"
import { FakeStreamingChatModel } from "@langchain/core/utils/testing"
import { createAgent, fakeModel, tool } from "langchain"
import * as z from "zod"
import { type RunSummary, type RunnableLike, agentRoutes } from "../index.ts"

const Body = z.object({ question: z.string().max(200) })
/** An AI message that reports its tokens, as a provider's would. */
function ai(fields: ConstructorParameters<typeof AIMessage>[0], input: number, output: number) {
  return Object.assign(new AIMessage(fields), {
    usage_metadata: { input_tokens: input, output_tokens: output, total_tokens: input + output },
  })
}

const weather = tool(async ({ city }: { city: string }) => `sunny in ${city}`, {
  name: "weather",
  description: "The weather in a city.",
  schema: z.object({ city: z.string() }),
})

/** An agent that calls its tool once and then answers: two model calls, 42 tokens. */
function weatherAgent() {
  const model = fakeModel()
    .respond(
      ai(
        {
          content: "",
          tool_calls: [{ id: "call_1", name: "weather", args: { city: "Rio" } }],
          additional_kwargs: { provider_internal: "not for clients" },
        },
        10,
        5,
      ),
    )
    .respond(ai({ content: "It is sunny in Rio." }, 20, 7))
  return createAgent({ model, tools: [weather] })
}

const toInput = ({ body }: { body: { question: string } }) => ({
  messages: [new HumanMessage(body.question)],
})

/** A run that sends one part and then waits until it is aborted. */
function stuck(): RunnableLike & { readonly aborted: Promise<unknown> } {
  const { promise, resolve } = Promise.withResolvers<unknown>()
  const wait = (signal: AbortSignal) =>
    new Promise<never>((_, reject) => {
      signal.addEventListener("abort", () => {
        resolve(signal.reason)
        reject(signal.reason)
      })
    })
  return {
    aborted: promise,
    invoke: (_input, config) => wait(config?.signal as AbortSignal),
    async stream(_input, config) {
      return (async function* () {
        yield ["updates", { started: true }]
        await wait(config?.signal as AbortSignal)
      })()
    },
  }
}

const servers: { stop(force: boolean): Promise<void> }[] = []
function serve(app: Bunny): string {
  const built = app.build()
  const server = Bun.serve({ port: 0, idleTimeout: 30, fetch: (req) => built.fetch(req) })
  servers.push(server)
  return server.url.origin
}
afterAll(async () => {
  await Promise.all(servers.map((server) => server.stop(true)))
})

async function collect(baseUrl: string, path: string, body: unknown, headers = {}) {
  const events: { type: string; data: unknown }[] = []
  for await (const event of subscribe(path, { baseUrl, body, headers })) {
    events.push({ type: event.type, data: JSON.parse(event.data) })
  }
  return events
}

const post = (baseUrl: string, path: string, body: unknown, headers = {}) =>
  fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  })

describe("agentRoutes", () => {
  test("streams the run as events and ends with what it used", async () => {
    const finished: RunSummary[] = []
    const baseUrl = serve(
      new Bunny().router({
        chat: agentRoutes("/chat", weatherAgent(), {
          body: Body,
          input: toInput,
          onFinish: (run) => void finished.push(run),
        }),
      }),
    )
    const events = await collect(baseUrl, "/chat/stream", { question: "Weather in Rio?" })

    expect([...new Set(events.map((event) => event.type))].sort()).toEqual([
      "end",
      "messages",
      "updates",
    ])
    const text = JSON.stringify(events)
    expect(text).toContain("It is sunny in Rio.")
    expect(text).toContain("sunny in Rio")
    // Messages are plain objects, without LangChain's constructor record or provider fields.
    expect(text).not.toContain('"lc"')
    expect(text).not.toContain("provider_internal")
    const [message] = events.find((event) => event.type === "messages")!.data as [
      { type: string; tool_calls: { name: string }[] },
    ]
    expect(message.type).toBe("ai")
    expect(message.tool_calls[0]!.name).toBe("weather")

    const end = events.at(-1)!
    expect(end.type).toBe("end")
    expect(end.data).toMatchObject({
      usage: { total: { inputTokens: 30, outputTokens: 12, totalTokens: 42 }, calls: 2 },
    })
    expect(finished).toHaveLength(1)
    expect(finished[0]).toMatchObject({ outcome: "done", usage: { total: { totalTokens: 42 } } })
  })

  test("answers with the result as JSON", async () => {
    const baseUrl = serve(
      new Bunny().router({
        chat: agentRoutes("/chat", weatherAgent(), { body: Body, input: toInput }),
      }),
    )
    const res = await post(baseUrl, "/chat", { question: "Weather in Rio?" })
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toContain("application/json")
    const { messages } = (await res.json()) as { messages: { type: string; content: string }[] }
    expect(messages.map((message) => message.type)).toEqual(["human", "ai", "tool", "ai"])
    expect(messages.at(-1)!.content).toBe("It is sunny in Rio.")
  })

  test("refuses a body the schema rejects, before anything runs", async () => {
    const run = stuck()
    const invoked = spyOn(run, "invoke")
    const baseUrl = serve(new Bunny().router({ chat: agentRoutes("/chat", run, { body: Body }) }))
    for (const path of ["/chat", "/chat/stream"]) {
      const res = await post(baseUrl, path, { question: 42 })
      expect(res.status).toBe(400)
    }
    expect(invoked).not.toHaveBeenCalled()
  })

  test("a client that leaves stops the run", async () => {
    const run = stuck()
    const finished = Promise.withResolvers<RunSummary>()
    const baseUrl = serve(
      new Bunny().router({
        chat: agentRoutes("/chat", run, { body: Body, onFinish: (r) => finished.resolve(r) }),
      }),
    )
    const controller = new AbortController()
    const reading = (async () => {
      for await (const _ of subscribe("/chat/stream", {
        baseUrl,
        body: { question: "?" },
        signal: controller.signal,
      })) {
        controller.abort()
      }
    })().catch(() => {})
    await reading
    await run.aborted
    expect((await finished.promise).outcome).toBe("cancelled")
  })

  test("a client that leaves stops a real model", async () => {
    // 400 characters at 20 ms each: eight seconds if nothing stopped it.
    const model = new FakeStreamingChatModel({
      sleep: 20,
      responses: [new AIMessage("x".repeat(400))],
    })
    const finished = Promise.withResolvers<RunSummary>()
    const baseUrl = serve(
      new Bunny().router({
        chat: agentRoutes("/chat", createAgent({ model, tools: [] }), {
          body: Body,
          input: toInput,
          streamMode: "messages",
          onFinish: (r) => finished.resolve(r),
        }),
      }),
    )
    const controller = new AbortController()
    let seen = 0
    await (async () => {
      for await (const _ of subscribe("/chat/stream", {
        baseUrl,
        body: { question: "?" },
        signal: controller.signal,
      })) {
        if (++seen === 3) controller.abort()
      }
    })().catch(() => {})
    const summary = await finished.promise
    expect(summary.outcome).toBe("cancelled")
    expect(summary.durationMs).toBeLessThan(2000)
  })

  test("the timeout stops the run and says so", async () => {
    const run = stuck()
    const baseUrl = serve(
      new Bunny().router({ chat: agentRoutes("/chat", run, { body: Body, timeoutMs: 60 }) }),
    )
    const events = await collect(baseUrl, "/chat/stream", { question: "?" })
    expect(events.at(-1)).toEqual({
      type: "error",
      data: { code: "run_timeout", message: "The run took too long and was stopped." },
    })
    expect(((await run.aborted) as Error).name).toBe("TimeoutError")

    const res = await post(baseUrl, "/chat", { question: "?" })
    expect(res.status).toBe(504)
    expect(JSON.stringify(await res.json())).toContain("run_timeout")
  })

  test("a failure mid-stream doesn't tell the client why, unless it is a BunnyError", async () => {
    const failing = (error: Error): RunnableLike => ({
      invoke: () => Promise.reject(error),
      async stream() {
        return (async function* () {
          yield ["updates", { step: 1 }]
          throw error
        })()
      },
    })
    const logged = spyOn(console, "error").mockImplementation(() => {})
    const baseUrl = serve(
      new Bunny().router({
        crash: agentRoutes("/crash", failing(new Error("api key sk-secret rejected")), {
          body: Body,
        }),
        refuse: agentRoutes(
          "/refuse",
          failing(
            new BunnyError({ status: 422, code: "off_topic", message: "Ask about weather." }),
          ),
          { body: Body },
        ),
      }),
    )
    const crash = await collect(baseUrl, "/crash/stream", { question: "?" })
    expect(crash.map((event) => event.type)).toEqual(["updates", "error"])
    expect(crash.at(-1)!.data).toEqual({ code: "run_failed", message: "The run failed." })
    expect(JSON.stringify(crash)).not.toContain("sk-secret")
    expect(logged).toHaveBeenCalledTimes(1)

    const invoked = await post(baseUrl, "/crash", { question: "?" })
    expect(invoked.status).toBe(500)
    expect(await invoked.text()).not.toContain("sk-secret")

    const refuse = await collect(baseUrl, "/refuse/stream", { question: "?" })
    expect(refuse.at(-1)!.data).toEqual({ code: "off_topic", message: "Ask about weather." })
    logged.mockRestore()
  })

  test("fifty runs at once each keep their own caller", async () => {
    const echo: RunnableLike = {
      async invoke(input, config) {
        await Bun.sleep(Math.random() * 20)
        return { input, user: (config?.configurable as { user: string }).user }
      },
      async stream(input, config) {
        return (async function* () {
          await Bun.sleep(Math.random() * 20)
          yield ["updates", { input, user: (config?.configurable as { user: string }).user }]
        })()
      },
    }
    const baseUrl = serve(
      new Bunny().router({
        echo: agentRoutes("/echo", echo, {
          body: Body,
          // The client can't choose this: it isn't read from the body.
          config: ({ req }) => ({ configurable: { user: req.headers.get("x-user") } }),
        }),
      }),
    )
    const results = await Promise.all(
      Array.from({ length: 50 }, async (_, i) => {
        const headers = { "x-user": `u${i}` }
        const body = { question: `q${i}` }
        const invoked = (await (await post(baseUrl, "/echo", body, headers)).json()) as unknown
        const [streamed] = await collect(baseUrl, "/echo/stream", body, headers)
        return [invoked, streamed!.data]
      }),
    )
    results.forEach(([invoked, streamed], i) => {
      const expected = { input: { question: `q${i}` }, user: `u${i}` }
      expect(invoked).toEqual(expected)
      expect(streamed).toEqual(expected)
    })
  })
})
