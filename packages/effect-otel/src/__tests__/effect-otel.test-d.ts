/**
 * Compile-time assertions. Checked by `bun check`, never run: `*.test.ts` files are excluded
 * from the typecheck, so type claims live here.
 */
import { ok } from "@bunnyts/core"
import { TaggedHttpError, bunnyEffect } from "@bunnyts/effect"
import { otel } from "@bunnyts/otel"
import { trace } from "@opentelemetry/api"
import { BasicTracerProvider } from "@opentelemetry/sdk-trace-base"
import { effectOtel, otelTracer, otelTracerLayer } from "../index.ts"

class Missing extends TaggedHttpError("Missing", { status: 404 }) {}

// The tracers people actually have are accepted as they are.
const fromSdk = new BasicTracerProvider().getTracer("app")
const fromApi = trace.getTracer("app")
void otelTracer(fromSdk)
void otelTracerLayer(fromApi)

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
declare function assertType<_Holds extends true>(): void

// With the middleware in the chain, `.catchTags()` still gets the app's own error classes.
void bunnyEffect()
  .use(otel({ tracer: fromSdk }))
  .use(effectOtel({ tracer: fromApi }))
  .get("/thing", function* () {
    yield* new Missing({})
    return ok({})
  })
  .catchTags({
    Missing: (error) => {
      assertType<Equal<typeof error, Missing>>()
      return { status: 404, code: "missing", message: error._tag }
    },
  })
