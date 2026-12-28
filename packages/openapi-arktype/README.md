# @bunnyts/openapi-arktype

ArkType `SchemaConverter` for `@bunnyts/openapi`.

## Install

```bash
bunx bunny add openapi openapi-arktype
bun add arktype
```

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { openapiHandlers } from "@bunnyts/openapi"
import { arktypeConverter } from "@bunnyts/openapi-arktype"

const app = new Bunny().get("/health", "ok")
const oa = openapiHandlers(app.build(), { converters: [arktypeConverter] })

app.get("/openapi.json", ({ req }) => oa.spec(req))
app.get("/docs", ({ req }) => oa.docs(req))

export default app
```

## Docs

Full guide and API reference: **[bunnyts.bonafe.org/docs/packages/openapi-arktype](https://bunnyts.bonafe.org/docs/packages/openapi-arktype)**.

## License

MIT
