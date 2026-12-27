# @bunnyts/otel

OpenTelemetry tracing + SLO histograms for BunnyTS.

## Install

```bash
bunx bunny add otel
```

Wires the alias `@bunnyts/otel` to `src/bunny/otel/` (configurable in `bunny.config.json`). See [bunnyts.bonafe.org](https://bunnyts.bonafe.org) for the full registry.

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { otel } from "@bunnyts/otel"
import { trace } from "@opentelemetry/api"

export default new Bunny().use(otel({ tracer: trace.getTracer("my-api") })).listen(3000)
```

## Docs

Full guide and API reference: **[bunnyts.bonafe.org/docs/packages/otel](https://bunnyts.bonafe.org/docs/packages/otel)**.

## License

MIT
