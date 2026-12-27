# @bunnyts/csp

Content-Security-Policy + sibling headers (CSP, CORP, COEP, COOP, Report-To) for BunnyTS.

## Install

```bash
bunx bunny add csp
```

Wires the alias `@bunnyts/csp` to `src/bunny/csp/` (configurable in `bunny.config.json`). See [bunnyts.bonafe.org](https://bunnyts.bonafe.org) for the full registry.

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { csp } from "@bunnyts/csp"

export default new Bunny().use(csp()).listen(3000)
```

## Docs

Full guide and API reference: **[bunnyts.bonafe.org/docs/packages/csp](https://bunnyts.bonafe.org/docs/packages/csp)**.

## License

MIT
