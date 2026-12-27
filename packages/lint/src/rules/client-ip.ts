/** `bunny/client-ip`: a forwarding header is whatever the client typed; `clientIp()` knows which proxy to trust. */

import { type Rule, child, children, isHeaders, lastName, stringValue } from "../ast.ts"

const FORWARDING_HEADERS = new Set([
  "x-forwarded-for",
  "x-real-ip",
  "x-client-ip",
  "true-client-ip",
  "cf-connecting-ip",
  "forwarded",
])

const isForwarding = (name: string | undefined) =>
  name !== undefined && FORWARDING_HEADERS.has(name.toLowerCase())

export const clientIp: Rule = {
  meta: {
    type: "problem",
    docs: { description: "Read the client address with clientIp(), not from a forwarding header" },
    messages: {
      header:
        "A client can send any value in this header. Read the address with `clientIp()` from @bunnyts/core, which only trusts the proxies you configure.",
    },
    schema: [],
  },
  create(context) {
    return {
      // headers.get("x-forwarded-for")
      CallExpression(node) {
        const callee = child(node, "callee")
        if (callee?.type !== "MemberExpression" || lastName(callee) !== "get") return
        if (!isHeaders(child(callee, "object"))) return
        const name = children(node, "arguments")[0]
        if (name && isForwarding(stringValue(name))) {
          context.report({ node: name, messageId: "header" })
        }
      },
      // headers["x-forwarded-for"]
      MemberExpression(node) {
        if (!node.computed || !isHeaders(child(node, "object"))) return
        const parent = node.parent
        if (parent?.type === "AssignmentExpression" && parent.left === node) return
        const name = child(node, "property")
        if (name && isForwarding(stringValue(name))) {
          context.report({ node: name, messageId: "header" })
        }
      },
    }
  },
}
