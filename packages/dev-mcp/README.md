# @bunnyts/dev-mcp

Dev-mode app-as-MCP server — exposes `/.bunny/mcp` with introspection + replay tools.

## Install

```bash
bunx bunny add dev-mcp
```

Wires the alias `@bunnyts/dev-mcp` to `src/bunny/dev-mcp/` (configurable in `bunny.config.json`). See [bunnyts.bonafe.org](https://bunnyts.bonafe.org) for the full registry.

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { devMcp } from "@bunnyts/dev-mcp"

const app = new Bunny()
if (process.env.NODE_ENV !== "production") app.use(devMcp())
export default app.listen(3000)
```

## Docs

Full guide and API reference: **[bunnyts.bonafe.org/docs/packages/dev-mcp](https://bunnyts.bonafe.org/docs/packages/dev-mcp)**.

## License

MIT
