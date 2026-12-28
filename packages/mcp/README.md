# @bunnyts/mcp

Model Context Protocol (MCP) adapter for BunnyTS — turn any BunnyTS app into an MCP server.

## Install

```bash
bunx bunny add mcp
```

Wires the alias `@bunnyts/mcp` to `src/bunny/mcp/` (configurable in `bunny.config.json`). See [bunnyts.bonafe.org](https://bunnyts.bonafe.org) for the full registry.

## Usage

```ts
import { Bunny, ok } from "@bunnyts/core"
import { mcpServer } from "@bunnyts/mcp"

const app = new Bunny().get("/ping", () => ok({ pong: true }))

const server = mcpServer(app.build())
Bun.serve({ port: 5174, fetch: server.handle })
```

Pass `oauth` to enable OAuth 2.1 Resource Server protection (RFC 9728 `/.well-known/oauth-protected-resource` discovery, RFC 8707 audience binding, and RFC 6750 Bearer `WWW-Authenticate` / `toolScopes` challenges).

## Docs

Full guide and API reference: **[bunnyts.bonafe.org/docs/packages/mcp](https://bunnyts.bonafe.org/docs/packages/mcp)**.

## License

MIT
