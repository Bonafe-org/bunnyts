# @bunnyts/openapi-zod

Zod (v3 + v4) `SchemaConverter` for `@bunnyts/openapi`.

## Install

```bash
bunx bunny add openapi openapi-zod
bun add zod
```

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { openapiHandlers } from "@bunnyts/openapi"
import { zodConverter } from "@bunnyts/openapi-zod"

const app = new Bunny().get("/health", "ok")
const oa = openapiHandlers(app.build(), { converters: [zodConverter] })

app.get("/openapi.json", ({ req }) => oa.spec(req))
app.get("/docs", ({ req }) => oa.docs(req))

export default app
```

## Docs

Full guide and API reference: **[bunnyts.bonafe.org/docs/packages/openapi-zod](https://bunnyts.bonafe.org/docs/packages/openapi-zod)**.

## License

MIT
