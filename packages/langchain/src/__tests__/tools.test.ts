/** `routeTools`, `trackUsage` spans, and the wire format. */

import { describe, expect, test } from "bun:test"
import { Bunny, BunnyError, ok, route } from "@bunnyts/core"
import { AIMessage, HumanMessage, ToolMessage } from "@langchain/core/messages"
import { createAgent, fakeModel } from "langchain"
import * as z from "zod"
import { type SpanLike, agentRoutes, routeTools, toWire, trackUsage } from "../index.ts"

/** A notes API where reading needs a token, as the tools of an agent would. */
function notesApi() {
  const seen: { authorization: string | null; cookie: string | null; extra: string | null }[] = []
  const api = new Bunny()
    .use(
      route
        .get("/notes/:id")
        .meta({ name: "notes_get", mcp: { description: "Read a note by id." } })
        .handle(({ req, params }) => {
          seen.push({
            authorization: req.headers.get("authorization"),
            cookie: req.headers.get("cookie"),
            extra: req.headers.get("x-extra"),
          })
          if (req.headers.get("authorization") !== "Bearer ada") {
            throw new BunnyError({ status: 401, code: "unauthorized", message: "Sign in." })
          }
          return ok({ id: params.id, text: "buy milk" })
        }),
    )
    .use(
      route
        .post("/notes")
        .body(z.object({ text: z.string() }))
        .meta({ name: "notes_create", mcp: { description: "Create a note." } })
        .handle(({ body }) => ok({ id: "n2", text: body.text })),
    )
    .use(route.get("/admin").handle(() => ok({ secret: true })))
    .build()
  return { api, seen }
}

describe("routeTools", () => {
  test("offers the routes that have `meta.mcp`, with their input schemas", () => {
    const { api } = notesApi()
    const tools = routeTools(api)
    expect(tools.map((tool) => tool.name).sort()).toEqual(["notes_create", "notes_get"])
    expect(tools.find((tool) => tool.name === "notes_get")!.description).toBe("Read a note by id.")
    expect(routeTools(api, { only: ["notes_get"] }).map((tool) => tool.name)).toEqual(["notes_get"])
    expect(JSON.stringify(tools.find((tool) => tool.name === "notes_create")!.schema)).toContain(
      '"text"',
    )
  })

  test("outside a request a tool has no credentials, and the route's refusal is its answer", async () => {
    const { api } = notesApi()
    const [read] = routeTools(api, { only: ["notes_get"] })
    const answer = JSON.parse((await read!.invoke({ params: { id: "n1" } })) as string) as {
      error: number
    }
    expect(answer.error).toBe(401)
  })

  test("inside agentRoutes a tool acts as the caller, with only their credentials", async () => {
    const { api, seen } = notesApi()
    const model = fakeModel()
      .respondWithTools([{ id: "c1", name: "notes_get", args: { params: { id: "n1" } } }])
      .respond(new AIMessage("Your note says: buy milk"))
    const agent = createAgent({ model, tools: routeTools(api) })
    const app = new Bunny()
      .router({
        chat: agentRoutes("/chat", agent, {
          body: z.object({ question: z.string() }),
          input: ({ body }) => ({ messages: [new HumanMessage(body.question)] }),
        }),
      })
      .build()

    const res = await app.fetch(
      new Request("http://local/chat", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer ada",
          cookie: "sid=1",
          "x-extra": "not forwarded",
        },
        body: JSON.stringify({ question: "What's in my note?" }),
      }),
    )
    expect(res.status).toBe(200)
    const { messages } = (await res.json()) as { messages: { type: string; content: string }[] }
    expect(messages.find((message) => message.type === "tool")!.content).toBe(
      JSON.stringify({ id: "n1", text: "buy milk" }),
    )
    expect(seen).toEqual([{ authorization: "Bearer ada", cookie: "sid=1", extra: null }])
  })
})

describe("trackUsage", () => {
  test("opens a span per model call with the model and its tokens, and nothing of the prompt", async () => {
    const spans: {
      name: string
      context: unknown
      attributes: Record<string, unknown>
      status: number
      ended: boolean
    }[] = []
    const tracer = {
      startSpan(name: string, _options?: { kind?: number }, context?: unknown): SpanLike {
        const span = {
          name,
          context,
          attributes: {} as Record<string, unknown>,
          ended: false,
          status: 0,
        }
        spans.push(span)
        return {
          setAttribute: (key, value) => void (span.attributes[key] = value),
          setStatus: ({ code }) => void (span.status = code),
          end: () => void (span.ended = true),
        }
      },
    }
    const usage = trackUsage({ tracer, parentContext: "the request" })
    const model = fakeModel()
      .respond(
        Object.assign(new AIMessage("hi"), {
          usage_metadata: { input_tokens: 9, output_tokens: 1, total_tokens: 10 },
        }),
      )
      .respond(new Error("provider said: your prompt 'my password is hunter2' was refused"))
    await model.invoke([new HumanMessage("my password is hunter2")], {
      callbacks: [...usage.callbacks],
    })
    await model
      .invoke([new HumanMessage("my password is hunter2")], { callbacks: [...usage.callbacks] })
      .catch(() => {})

    expect(spans).toHaveLength(2)
    expect(spans.every((span) => span.ended && span.context === "the request")).toBe(true)
    expect(spans[0]!.attributes).toMatchObject({
      "gen_ai.operation.name": "chat",
      "gen_ai.usage.input_tokens": 9,
      "gen_ai.usage.output_tokens": 1,
    })
    expect(spans.map((span) => span.status)).toEqual([1, 2])
    expect(JSON.stringify(spans)).not.toContain("hunter2")
    expect(usage.totals()).toMatchObject({ total: { totalTokens: 10 }, calls: 1 })
  })

  test("says when a model reported no usage", async () => {
    const usage = trackUsage()
    await fakeModel()
      .respond(new AIMessage("hi"))
      .invoke("hi", { callbacks: [...usage.callbacks] })
    expect(usage.totals()).toMatchObject({
      total: { totalTokens: 0 },
      calls: 1,
      callsWithoutUsage: 1,
    })
  })
})

describe("toWire", () => {
  test("flattens messages wherever they are, and leaves the rest alone", () => {
    const value = {
      step: 1,
      messages: [
        new HumanMessage({ content: "hi", id: "m1" }),
        new AIMessage({
          content: "",
          tool_calls: [{ id: "c1", name: "t", args: { a: 1 } }],
          additional_kwargs: { raw: "x" },
        }),
        new ToolMessage({ content: "done", tool_call_id: "c1" }),
      ],
    }
    expect(JSON.parse(toWire(value))).toEqual({
      step: 1,
      messages: [
        { type: "human", content: "hi", id: "m1" },
        { type: "ai", content: "", tool_calls: [{ id: "c1", name: "t", args: { a: 1 } }] },
        { type: "tool", content: "done", tool_call_id: "c1" },
      ],
    })
    expect(JSON.parse(toWire(new HumanMessage("top")))).toEqual({ type: "human", content: "top" })
    expect(toWire(undefined)).toBe("null")
  })
})
