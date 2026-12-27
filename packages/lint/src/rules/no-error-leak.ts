/** `bunny/no-error-leak`: a caught error's text belongs in the log, not in the response. */

import { type Node, type Rule, child, children, lastName } from "../ast.ts"

/** Calls whose arguments end up in front of the client. `BunnyError` messages do too. */
const REACHES_CLIENT = new Set([
  "ok",
  "created",
  "accepted",
  "badRequest",
  "unauthorized",
  "forbidden",
  "notFound",
  "conflict",
  "unprocessable",
  "tooManyRequests",
  "text",
  "html",
  "jsonResponse",
  "Response",
  "BunnyError",
  "createError",
])

/** Calls that only reshape the text, so whatever encloses them still decides. */
const PASS_THROUGH = new Set(["String", "stringify", "slice", "trim", "toString", "concat"])

const LEAKY_FIELDS = new Set(["message", "stack"])

function isCall(node: Node): boolean {
  return node.type === "CallExpression" || node.type === "NewExpression"
}

function calledName(call: Node): string | undefined {
  const callee = child(call, "callee")
  // Response.json(...)
  if (callee?.type === "MemberExpression" && lastName(child(callee, "object")) === "Response") {
    return "Response"
  }
  return lastName(callee)
}

/** Whether the value of `node` is an argument of a call that answers the client. */
function reachesClient(node: Node): boolean {
  let below = node
  for (let at = node.parent; at; below = at, at = at.parent) {
    if (at.type.includes("Function") || at.type.endsWith("Statement")) return false
    if (!isCall(at)) continue
    const name = calledName(at)
    if (name !== undefined && PASS_THROUGH.has(name)) continue
    if (!children(at, "arguments").includes(below)) return false
    return name !== undefined && REACHES_CLIENT.has(name)
  }
  return false
}

/** `name instanceof SomeError`. A plain `Error` says nothing about who wrote the message. */
function narrows(guard: Node | undefined, name: string): boolean {
  return (
    guard?.type === "BinaryExpression" &&
    guard.operator === "instanceof" &&
    lastName(child(guard, "left")) === name &&
    lastName(child(guard, "right")) !== "Error"
  )
}

/** `if (!(name instanceof SomeError)) throw name` */
function rethrowsOthers(statement: Node, name: string): boolean {
  if (statement.type !== "IfStatement") return false
  const guard = child(statement, "test")
  if (guard?.type !== "UnaryExpression" || guard.operator !== "!") return false
  if (!narrows(child(guard, "argument"), name)) return false
  const then = child(statement, "consequent")
  const last = then?.type === "BlockStatement" ? children(then, "body").at(-1) : then
  return last?.type === "ThrowStatement" || last?.type === "ReturnStatement"
}

/** Whether `name` is the caught error here, and not already narrowed to a specific class. */
function isUncheckedCaughtError(node: Node, name: string): boolean {
  let below = node
  for (let at = node.parent; at; below = at, at = at.parent) {
    if (at.type === "IfStatement" || at.type === "ConditionalExpression") {
      if (at.consequent === below && narrows(child(at, "test"), name)) return false
    }
    if (at.type === "BlockStatement") {
      const body = children(at, "body")
      const before = body.slice(0, Math.max(0, body.indexOf(below)))
      if (before.some((statement) => rethrowsOthers(statement, name))) return false
    }
    if (at.type === "CatchClause") {
      const param = child(at, "param")
      if (param?.type === "Identifier" && param.name === name) return true
    }
  }
  return false
}

/** The identifier under `e`, `(e as Error)`, and `e!`. */
function unwrap(node: Node | undefined): Node | undefined {
  if (node?.type === "TSAsExpression" || node?.type === "TSNonNullExpression") {
    return unwrap(child(node, "expression"))
  }
  return node
}

export const noErrorLeak: Rule = {
  meta: {
    type: "problem",
    docs: { description: "Keep the text of a caught error out of responses" },
    messages: {
      leak: "This sends the text of a caught error to the client, which can expose queries, paths, or keys. Log the error and answer with a message you wrote, or rethrow it.",
    },
    schema: [],
  },
  create(context) {
    return {
      MemberExpression(node) {
        const field = lastName(node)
        if (field === undefined || !LEAKY_FIELDS.has(field)) return
        const error = unwrap(child(node, "object"))
        if (error?.type !== "Identifier") return
        if (isUncheckedCaughtError(node, error.name as string) && reachesClient(node)) {
          context.report({ node, messageId: "leak" })
        }
      },
      // String(e) and `${e}`
      Identifier(node) {
        const parent = node.parent
        const inTemplate = parent?.type === "TemplateLiteral"
        const inString =
          parent?.type === "CallExpression" &&
          lastName(child(parent, "callee")) === "String" &&
          children(parent, "arguments").includes(node)
        if (!inTemplate && !inString) return
        if (isUncheckedCaughtError(node, node.name as string) && reachesClient(node)) {
          context.report({ node, messageId: "leak" })
        }
      },
    }
  },
}
