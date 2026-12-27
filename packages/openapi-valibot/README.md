# @bunnyts/openapi-valibot

Valibot `SchemaConverter` for `@bunnyts/openapi`.

## Install

```bash
bunx bunny add openapi openapi-valibot
bun add valibot
```

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { openapiHandlers } from "@bunnyts/openapi"
import { valibotConverter } from "@bunnyts/openapi-valibot"

const app = new Bunny().get("/health", "ok")
const oa = openapiHandlers(app.build(), { converters: [valibotConverter] })

app.get("/openapi.json", ({ req }) => oa.spec(req))
app.get("/docs", ({ req }) => oa.docs(req))

export default app
```

## Docs

Full guide and API reference: **[bunnyts.bonafe.org/docs/packages/openapi-valibot](https://bunnyts.bonafe.org/docs/packages/openapi-valibot)**.

## License

MIT
