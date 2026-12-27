# @bunnyts/openapi

OpenAPI 3.1 / 3.2 serializer and Scalar API Reference (with optional Swagger UI) for BunnyTS with automatic Standard JSON Schema v1 detection and pluggable `SchemaConverter` support.

## Install

```bash
bunx bunny add openapi
```

Zod v4, ArkType v2.1+, and Effect Schema project automatically via Standard JSON Schema v1. Valibot does not implement it, so add `openapi-valibot` and pass its converter. For older Zod and ArkType versions, use `openapi-zod` or `openapi-arktype`.

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { openapiHandlers } from "@bunnyts/openapi"

const app = new Bunny().get("/health", "ok")
const oa = openapiHandlers(app.build(), { openapiVersion: "3.2.0" })

app.get("/openapi.json", ({ req }) => oa.spec(req))
app.get("/docs", ({ req }) => oa.docs(req))

export default app
```

## Docs

Full guide and API reference: **[bunnyts.bonafe.org/docs/packages/openapi](https://bunnyts.bonafe.org/docs/packages/openapi)**.

## License

MIT
