# @bunnyts/effect-otel

Exports [Effect](https://effect.website) spans through your OpenTelemetry tracer, nested under the request span that `@bunnyts/otel` opens.

## Install

```bash
bunx bunny add effect-otel
bun add effect @opentelemetry/api
```

Wires the alias `@bunnyts/effect-otel` to `src/bunny/effect-otel/` (configurable in `bunny.config.json`). See [bunnyts.bonafe.org](https://bunnyts.bonafe.org) for the full registry.

## Usage

```ts
import { ok } from "@bunnyts/core"
import { bunnyEffect } from "@bunnyts/effect"
import { effectOtel } from "@bunnyts/effect-otel"
import { otel } from "@bunnyts/otel"
import { trace } from "@opentelemetry/api"
import { Effect } from "effect"

const tracer = trace.getTracer("billing-api")

const loadInvoice = (id: string) =>
  Effect.succeed({ id, total: 4200 }).pipe(
    Effect.tap(() => Effect.annotateCurrentSpan("invoice.id", id)),
    Effect.withSpan("db.loadInvoice"),
  )

export default bunnyEffect()
  .use(otel({ tracer }))
  .use(effectOtel({ tracer }))
  .get("/invoices/:id", function* ({ params }) {
    return ok(yield* loadInvoice(params.id))
  })
```

Outside a request, use `otelTracerLayer(tracer)` or `Effect.withTracer(otelTracer(tracer))`.

A caller's `traceparent` header is trusted only when `otel({ acceptTraceparent: true })` says so; `effectOtel()` never reads it.

Docs: [bunnyts.bonafe.org/docs/packages/effect-otel](https://bunnyts.bonafe.org/docs/packages/effect-otel)
