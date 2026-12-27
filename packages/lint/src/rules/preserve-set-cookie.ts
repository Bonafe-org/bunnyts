/** `bunny/preserve-set-cookie`: copying headers with `set()` keeps only the last cookie. */

import { type Node, type Rule, child, children, descendants, isHeaders, lastName } from "../ast.ts"

/** Whether `body` calls `something.set(name, value)` with exactly these two variables. */
function setsBoth(body: Node | undefined, name: unknown, value: unknown): boolean {
  if (!body || name === undefined || value === undefined) return false
  for (const node of descendants(body)) {
    if (node.type !== "CallExpression") continue
    const callee = child(node, "callee")
    if (callee?.type !== "MemberExpression" || lastName(callee) !== "set") continue
    const [first, second] = children(node, "arguments")
    if (first?.name === name && second?.name === value) return true
  }
  return false
}

export const preserveSetCookie: Rule = {
  meta: {
    type: "problem",
    docs: { description: "Copy headers without dropping Set-Cookie values" },
    messages: {
      cookies:
        "A response can carry several Set-Cookie headers, and `set()` keeps only the last. Copy them with `getSetCookie()` and `append()`.",
    },
    schema: [],
  },
  create(context) {
    return {
      // from.headers.forEach((value, name) => to.set(name, value))
      CallExpression(node) {
        const callee = child(node, "callee")
        if (callee?.type !== "MemberExpression" || lastName(callee) !== "forEach") return
        if (!isHeaders(child(callee, "object"))) return
        const callback = children(node, "arguments")[0]
        if (!callback) return
        const [value, name] = children(callback, "params")
        if (setsBoth(child(callback, "body"), name?.name, value?.name)) {
          context.report({ node, messageId: "cookies" })
        }
      },
      // for (const [name, value] of from.headers) to.set(name, value)
      ForOfStatement(node) {
        if (!isHeaders(child(node, "right"))) return
        const left = child(node, "left")
        const pattern = left && children(left, "declarations")[0]
        const [name, value] = children((pattern && child(pattern, "id")) ?? node, "elements")
        if (setsBoth(child(node, "body"), name?.name, value?.name)) {
          context.report({ node, messageId: "cookies" })
        }
      },
    }
  },
}
