# @bunnyts/otel

OpenTelemetry tracing + SLO histograms for BunnyTS.

## Install

```bash
bunx bunny add otel
```

Wires the alias `@bunnyts/otel` to `src/bunny/otel/` (configurable in `bunny.config.json`). See [bunny.bonafe.org](https://bunny.bonafe.org) for the full registry.

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { otel } from "@bunnyts/otel"
import { trace } from "@opentelemetry/api"

export default new Bunny().use(otel({ tracer: trace.getTracer("my-api") })).listen(3000)
```

## Docs

Full guide and API reference: **[bunny.bonafe.org/docs/packages/otel](https://bunny.bonafe.org/docs/packages/otel)**.

## License

MIT
