/**
 * @bunnyts/lint — BunnyTS rules for `bun lint`.
 *
 * The plugin uses the ESLint plugin format and has no dependencies. Load it from
 * `bunfig.toml` with `plugins = ["./src/bunny/lint/index.ts"]` and turn each
 * rule on under `[lint.rules]`, as in `"bunny/client-ip" = "error"`.
 */

import type { Rule } from "./ast.ts"
import { clientIp } from "./rules/client-ip.ts"
import { importBoundaries } from "./rules/import-boundaries.ts"
import { noErrorLeak } from "./rules/no-error-leak.ts"
import { noSecretFallback } from "./rules/no-secret-fallback.ts"
import { preserveSetCookie } from "./rules/preserve-set-cookie.ts"
import { timingSafeSecret } from "./rules/timing-safe-secret.ts"

export type { Node, Rule, RuleContext } from "./ast.ts"
export type { Boundary } from "./rules/import-boundaries.ts"

export interface LintPlugin {
  readonly meta: { readonly name: string }
  readonly rules: Readonly<Record<string, Rule>>
}

const plugin: LintPlugin = {
  meta: { name: "bunny" },
  rules: {
    "client-ip": clientIp,
    "import-boundaries": importBoundaries,
    "no-error-leak": noErrorLeak,
    "no-secret-fallback": noSecretFallback,
    "preserve-set-cookie": preserveSetCookie,
    "timing-safe-secret": timingSafeSecret,
  },
}

export default plugin
