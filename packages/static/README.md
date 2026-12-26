# @bunnyts/static

Zero-copy static file & SPA server plugin for BunnyTS powered by `Bun.file()`.

## Install

```bash
bunx bunny add static
```

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { staticFiles } from "@bunnyts/static"

export default new Bunny()
  .use(
    staticFiles({
      root: "./public",
      prefix: "/assets",
      maxAge: 31536000,
      immutable: true,
      precompressed: true,
    }),
  )
  .get("/api/health", () => ({ ok: true }))
```

## Features

- Zero-copy file responses via `Bun.file()` (OS `sendfile`).
- Strict path-traversal & dotfile protection (`dotfiles: "deny"` by default).
- Fast `mtime + size` weak ETags + `If-None-Match` → `304 Not Modified` without reading file bytes.
- HTTP `Range` (`206 Partial Content`) via zero-copy `Bun.file().slice()`.
- Precompressed `.zst`, `.br`, and `.gz` sidecar negotiation.
- Single-page app (`spa: true`) fallback routing.

## License

MIT
