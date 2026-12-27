/** `bunny/no-secret-fallback`: a default secret in the source is a public one. */

import { type Node, type Rule, child, lastName, stringValue } from "../ast.ts"

const SECRET_VARIABLE = /(?:SECRET|PASSWORD|TOKEN|PRIVATE_KEY|API_KEY|SIGNING_KEY)$/

/** `process.env.X`, `Bun.env.X`, and `import.meta.env.X`. */
function environmentVariable(node: Node | undefined): string | undefined {
  if (node?.type !== "MemberExpression") return undefined
  return lastName(child(node, "object")) === "env" ? lastName(node) : undefined
}

export const noSecretFallback: Rule = {
  meta: {
    type: "problem",
    docs: { description: "Don't fall back to a secret written in the source" },
    messages: {
      fallback:
        "When the variable is missing, the app runs with a secret anyone can read in the source. Declare it with `defineEnv()` so a missing value stops the boot.",
    },
    schema: [],
  },
  create(context) {
    return {
      LogicalExpression(node) {
        if (node.operator !== "??" && node.operator !== "||") return
        const variable = environmentVariable(child(node, "left"))
        if (variable === undefined || !SECRET_VARIABLE.test(variable)) return
        const fallback = child(node, "right")
        if (fallback && stringValue(fallback)) {
          context.report({ node: fallback, messageId: "fallback" })
        }
      },
    }
  },
}
