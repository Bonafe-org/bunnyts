import { describe, expect, test } from "bun:test"
import { ok } from "@bunnyts/core"
import { TaggedHttpError, bunnyEffect } from "@bunnyts/effect"
import { otel } from "@bunnyts/otel"
import {
  AlwaysOffSampler,
  AlwaysOnSampler,
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-base"
import { Effect, Fiber, Tracer } from "effect"
import { effectOtel, otelTracer, otelTracerLayer } from "../index.ts"

class Boom extends TaggedHttpError("Boom", { status: 409, code: "boom" }) {}

/** The real SDK, so this breaks if the bridge stops speaking its API. */
function setup() {
  const exporter = new InMemorySpanExporter()
  const provider = new BasicTracerProvider({
    sampler: new AlwaysOnSampler(),
    spanProcessors: [new SimpleSpanProcessor(exporter)],
  })
  const tracer = provider.getTracer("test")
  const byName = (name: string) => {
    const span = exporter.getFinishedSpans().find((s) => s.name === name)
    if (span === undefined) throw new Error(`no span named ${name}`)
    return span
  }
  return { tracer, byName, spans: () => exporter.getFinishedSpans() }
}

const loadUser = (id: string) =>
  Effect.succeed({ id }).pipe(
    Effect.tap(() =>
      Effect.annotateCurrentSpan({ "user.id": id, tags: ["a", "b"], meta: { n: 1 } }),
    ),
    Effect.withSpan("db.loadUser"),
  )

describe("effectOtel", () => {
  test("Effect spans are exported under the request's server span", async () => {
    const { tracer, byName, spans } = setup()
    const app = bunnyEffect()
      .use(otel({ tracer }))
      .use(effectOtel({ tracer }))
      .get("/users/:id", function* ({ params }) {
        const user = yield* loadUser(params.id).pipe(Effect.withSpan("users.get"))
        return ok(user)
      })

    const res = await app.fetch(new Request("http://local/users/u1"))
    expect(res.status).toBe(200)

    const server = byName("GET /users/:id")
    const outer = byName("users.get")
    const inner = byName("db.loadUser")
    expect(spans()).toHaveLength(3)

    // One trace, nested as the code is.
    expect(outer.spanContext().traceId).toBe(server.spanContext().traceId)
    expect(inner.spanContext().traceId).toBe(server.spanContext().traceId)
    expect(outer.parentSpanContext?.spanId).toBe(server.spanContext().spanId)
    expect(inner.parentSpanContext?.spanId).toBe(outer.spanContext().spanId)

    // Attributes arrive in a form OpenTelemetry stores.
    expect(inner.attributes).toMatchObject({
      "user.id": "u1",
      tags: ["a", "b"],
      meta: '{"n":1}',
    })
  })

  test("a failing Effect span is marked as an error and records the exception", async () => {
    const { tracer, byName } = setup()
    const app = bunnyEffect()
      .use(otel({ tracer }))
      .use(effectOtel({ tracer }))
      .get("/boom", () => Effect.fail(new Boom()).pipe(Effect.withSpan("work")))

    const res = await app.fetch(new Request("http://local/boom"))
    expect(res.status).toBe(409)

    const work = byName("work")
    expect(work.status.code).toBe(2)
    expect(work.events.map((event) => event.name)).toContain("exception")
    expect(work.parentSpanContext?.spanId).toBe(byName("GET /boom").spanContext().spanId)
  })

  test("without otel() before it, Effect spans start their own trace", async () => {
    const { tracer, byName, spans } = setup()
    const app = bunnyEffect()
      .use(effectOtel({ tracer }))
      .get("/users/:id", ({ params }) => Effect.map(loadUser(params.id), ok))

    await app.fetch(new Request("http://local/users/u1"))
    expect(spans()).toHaveLength(1)
    expect(byName("db.loadUser").parentSpanContext).toBeUndefined()
  })

  test("with trace: true the request is still one exported span, not two", async () => {
    const { tracer, byName, spans } = setup()
    const app = bunnyEffect({ trace: true })
      .use(otel({ tracer }))
      .use(effectOtel({ tracer }))
      .get("/users/:id", ({ params }) => Effect.map(loadUser(params.id), ok))

    await app.fetch(new Request("http://local/users/u1"))
    expect(
      spans()
        .map((span) => span.name)
        .sort(),
    ).toEqual(["GET /users/:id", "db.loadUser"])
    expect(byName("db.loadUser").parentSpanContext?.spanId).toBe(
      byName("GET /users/:id").spanContext().spanId,
    )
  })

  test("an inbound traceparent is not trusted unless otel() accepts it", async () => {
    const { tracer, byName } = setup()
    const inbound = "0af7651916cd43dd8448eb211c80319c"
    const app = bunnyEffect()
      .use(otel({ tracer }))
      .use(effectOtel({ tracer }))
      .get("/users/:id", ({ params }) => Effect.map(loadUser(params.id), ok))

    await app.fetch(
      new Request("http://local/users/u1", {
        headers: { traceparent: `00-${inbound}-b7ad6b7169203331-01` },
      }),
    )
    expect(byName("db.loadUser").spanContext().traceId).not.toBe(inbound)
  })
})

describe("otelTracer", () => {
  test("exports Effect spans outside a request, through a Layer", async () => {
    const { tracer, byName } = setup()

    await Effect.runPromise(
      loadUser("job").pipe(Effect.withSpan("job"), Effect.provide(otelTracerLayer(tracer))),
    )

    const job = byName("job")
    expect(job.parentSpanContext).toBeUndefined()
    expect(byName("db.loadUser").parentSpanContext?.spanId).toBe(job.spanContext().spanId)
    expect(job.endTime[0]).toBeGreaterThan(1_600_000_000)
  })

  test("links given when the span starts are exported", async () => {
    const { tracer, byName } = setup()
    const other = Tracer.externalSpan({
      traceId: "0af7651916cd43dd8448eb211c80319c",
      spanId: "b7ad6b7169203331",
    })

    await Effect.runPromise(
      Effect.void.pipe(
        Effect.withSpan("linked", { links: [{ span: other, attributes: { why: "batch" } }] }),
        Effect.withTracer(otelTracer(tracer)),
      ),
    )

    expect(byName("linked").links).toEqual([
      {
        context: { traceId: other.traceId, spanId: other.spanId, traceFlags: 1, isRemote: true },
        attributes: { why: "batch" },
      },
    ])
  })

  test("the OpenTelemetry sampler decides whether a span is sampled", async () => {
    const dropAll = new BasicTracerProvider({ sampler: new AlwaysOffSampler() }).getTracer("test")

    const sampled = await Effect.runPromise(
      Effect.currentSpan.pipe(
        Effect.map((span) => span.sampled),
        Effect.withSpan("dropped"),
        Effect.withTracer(otelTracer(dropAll)),
      ),
    )
    expect(sampled).toBe(false)
  })

  test("an interrupted span is flagged, not reported as an error", async () => {
    const { tracer, byName } = setup()

    await Effect.runPromise(
      Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(Effect.never.pipe(Effect.withSpan("waiting")))
        yield* Effect.sleep("10 millis")
        yield* Fiber.interrupt(fiber)
      }).pipe(Effect.withTracer(otelTracer(tracer))),
    )

    const waiting = byName("waiting")
    expect(waiting.status.code).not.toBe(2)
    expect(waiting.attributes["effect.interrupted"]).toBe(true)
  })
})
