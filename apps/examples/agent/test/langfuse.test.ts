/**
 * Traces of a real run in a Langfuse server you host. Skipped unless both are set up:
 *
 *   AGENT_LIVE_OLLAMA_MODEL=qwen3:4b-instruct \
 *   LANGFUSE_BASE_URL=http://localhost:3000 \
 *   LANGFUSE_PUBLIC_KEY=pk-lf-... LANGFUSE_SECRET_KEY=sk-lf-... \
 *   bun test test/langfuse.test.ts
 *
 * Two ways in, and what each one sends:
 *
 * - `tracer` on the routes, exported over OTLP: the model's name and token counts. No prompts.
 * - Langfuse's own LangChain handler in `config`: the whole run, prompts and answers included.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { Bunny } from "@bunnyts/core"
import { agentRoutes } from "@bunnyts/langchain"
import { CallbackHandler } from "@langfuse/langchain"
import { LangfuseSpanProcessor } from "@langfuse/otel"
import { ChatOllama } from "@langchain/ollama"
import { context, trace } from "@opentelemetry/api"
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http"
import { BasicTracerProvider, SimpleSpanProcessor } from "@opentelemetry/sdk-trace-base"
import { createAgent } from "langchain"
import * as z from "zod"

const MODEL = process.env.AGENT_LIVE_OLLAMA_MODEL
const BASE = process.env.LANGFUSE_BASE_URL
const PUBLIC_KEY = process.env.LANGFUSE_PUBLIC_KEY
const SECRET_KEY = process.env.LANGFUSE_SECRET_KEY
const live = describe.skipIf(!MODEL || !BASE || !PUBLIC_KEY || !SECRET_KEY)

const authorization = `Basic ${btoa(`${PUBLIC_KEY}:${SECRET_KEY}`)}`
/** Something only this run's prompt contains, to tell whether a prompt reached the server. */
const MARKER = `marker-${crypto.randomUUID()}`

const model = () =>
  new ChatOllama({
    model: MODEL ?? "",
    temperature: 0,
    ...(process.env.OLLAMA_HOST && { baseUrl: process.env.OLLAMA_HOST }),
  })

beforeAll(async () => {
  if (MODEL) await model().invoke("Reply with the single word: ok")
}, 600_000)

/** Langfuse ingests in the background, so a trace shows up a few seconds after it is sent. */
async function fromLangfuse<T>(path: string, ready: (body: T) => boolean): Promise<T> {
  let last = ""
  for (let attempt = 0; attempt < 60; attempt++) {
    const res = await fetch(`${BASE}${path}`, { headers: { authorization } })
    last = `${res.status} ${await res.clone().text()}`.slice(0, 300)
    if (res.ok) {
      const body = (await res.json()) as T
      if (ready(body)) return body
    }
    await Bun.sleep(1_000)
  }
  throw new Error(`Langfuse never had ${path}: ${last}`)
}

interface Observations {
  readonly data: readonly {
    readonly name?: string | null
    readonly type?: string
    readonly model?: string | null
    readonly input?: unknown
    readonly usageDetails?: Readonly<Record<string, number>>
  }[]
}

const observations = (traceId: string) =>
  `/api/public/v2/observations?traceId=${traceId}&fields=core,basic,usage,io,model`

const body = z.object({ message: z.string().min(1) })
const input = ({ body: { message } }: { readonly body: { readonly message: string } }) => ({
  messages: [{ role: "user", content: message }],
})
const ask = (app: { fetch(req: Request): Response | Promise<Response> }) =>
  app.fetch(
    new Request("http://local/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: `Reply with one short sentence. Ignore this: ${MARKER}` }),
    }),
  )

live("traces in a self-hosted Langfuse", () => {
  const providers: BasicTracerProvider[] = []
  afterAll(async () => {
    await Promise.all(providers.map((provider) => provider.shutdown()))
  })

  test("`tracer` sends each model call's name and tokens over OTLP, and no prompt", async () => {
    const provider = new BasicTracerProvider({
      spanProcessors: [
        new SimpleSpanProcessor(
          new OTLPTraceExporter({
            url: `${BASE}/api/public/otel/v1/traces`,
            headers: { authorization },
          }),
        ),
      ],
    })
    providers.push(provider)
    const tracer = provider.getTracer("example-agent")

    // The request's span, as `otel()` would open it. The model calls go under it.
    const root = tracer.startSpan("POST /chat")
    const traceId = root.spanContext().traceId
    const routes = agentRoutes("/chat", createAgent({ model: model(), tools: [] }), {
      body,
      input,
      tracer,
      parentContext: () => trace.setSpan(context.active(), root),
    })
    const res = await ask(new Bunny().router({ chat: routes }).build())
    expect(res.status).toBe(200)
    root.end()
    await provider.forceFlush()

    const found = await fromLangfuse<Observations>(observations(traceId), (t) =>
      t.data.some((o) => o.name?.startsWith("chat ")),
    )
    const call = found.data.find((o) => o.name?.startsWith("chat "))
    expect(call?.type).toBe("GENERATION")
    expect(call?.model).toBe(MODEL)
    expect(call?.name).toBe(`chat ${MODEL}`)
    expect(call?.usageDetails?.input ?? 0).toBeGreaterThan(0)
    expect(call?.usageDetails?.output ?? 0).toBeGreaterThan(0)
    expect(JSON.stringify(found)).not.toContain(MARKER)
  }, 180_000)

  test("Langfuse's handler in `config` sends the whole run, with the prompt", async () => {
    const provider = new BasicTracerProvider({
      spanProcessors: [
        new LangfuseSpanProcessor({
          baseUrl: BASE ?? "",
          publicKey: PUBLIC_KEY ?? "",
          secretKey: SECRET_KEY ?? "",
          exportMode: "immediate",
        }),
      ],
    })
    providers.push(provider)
    // The handler opens its spans on the global provider.
    trace.setGlobalTracerProvider(provider)

    const handler = new CallbackHandler()
    const routes = agentRoutes("/chat", createAgent({ model: model(), tools: [] }), {
      body,
      input,
      config: () => ({ callbacks: [handler] }),
    })
    const res = await ask(new Bunny().router({ chat: routes }).build())
    expect(res.status).toBe(200)
    await provider.forceFlush()

    const traceId = handler.last_trace_id ?? ""
    expect(traceId).not.toBe("")
    const found = await fromLangfuse<Observations>(observations(traceId), (t) =>
      t.data.some((o) => o.type === "GENERATION"),
    )
    const generation = found.data.find((o) => o.type === "GENERATION")
    expect(generation?.model).toBe(MODEL)
    expect(generation?.usageDetails?.input ?? 0).toBeGreaterThan(0)
    expect(JSON.stringify(generation?.input)).toContain(MARKER)
  }, 180_000)
})
