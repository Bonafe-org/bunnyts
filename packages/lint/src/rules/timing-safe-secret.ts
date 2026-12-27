/** `bunny/timing-safe-secret`: `===` returns sooner the earlier two strings differ. */

import { type Node, type Rule, child, lastName, stringValue } from "../ast.ts"

const EQUALITY = new Set(["===", "!==", "==", "!="])
const SECRET_NAME = /(?:secret|password|passwd|signature|hmac|api_?key|token)$/i
/** `confirmPassword` compares two things the same person just typed. */
const TYPED_TWICE = /confirm|repeat|again/i

function namesSecret(node: Node | undefined): boolean {
  const name = lastName(node)
  if (name === undefined || !SECRET_NAME.test(name)) return false
  // A variable called just `token` is as often a parser token or a lock owner.
  if (node?.type === "Identifier" && name === "token") return false
  // `SyntaxKind.Token` is an enum member; `API_TOKEN` is a constant holding a secret.
  return !/^[A-Z]/.test(name) || name === name.toUpperCase()
}

/** Comparing with a fixed value checks a state (`token === null`), not a secret. */
function isFixed(node: Node | undefined): boolean {
  if (!node) return true
  if (node.type === "Literal" || node.type === "UnaryExpression") return true
  return stringValue(node) !== undefined || lastName(node) === "undefined"
}

export const timingSafeSecret: Rule = {
  meta: {
    type: "problem",
    docs: { description: "Compare secrets with timingSafeEqualStr()" },
    messages: {
      compare:
        "Comparing a secret with an operator takes longer the more of it matches, which lets a caller guess it piece by piece. Use `timingSafeEqualStr()` from @bunnyts/core.",
    },
    schema: [],
  },
  create(context) {
    return {
      BinaryExpression(node) {
        if (!EQUALITY.has(node.operator as string)) return
        const left = child(node, "left")
        const right = child(node, "right")
        if (isFixed(left) || isFixed(right)) return
        if (!namesSecret(left) && !namesSecret(right)) return
        if (TYPED_TWICE.test(`${lastName(left)} ${lastName(right)}`)) return
        context.report({ node, messageId: "compare" })
      },
    }
  },
}
