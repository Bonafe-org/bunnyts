/** Replaces a reduce that copies its whole result for every element. */
import ts from "typescript"
import { isPrimitive, isPure } from "../analysis/purity.ts"
import { rangeOf } from "../analysis/tree.ts"
import type { Rule, RuleContext, RuleMatch } from "./rule.ts"
import { DECLARED_TYPES, DENSE_ARRAYS, isArray, methodCall, unwrap, walk } from "./syntax.ts"

const stripCast = (node: ts.Expression): ts.Expression => {
  const inner = unwrap(node)
  return ts.isAsExpression(inner) || ts.isSatisfiesExpression(inner)
    ? stripCast(inner.expression)
    : inner
}

function mentions(node: ts.Node, name: string): boolean {
  if (ts.isIdentifier(node) && node.text === name) return true
  return ts.forEachChild(node, (child) => mentions(child, name) || undefined) ?? false
}

/** What to call instead, given the callback's parameter list and its result expression. */
function rewrite(
  context: RuleContext,
  array: string,
  parameters: string,
  accumulator: string,
  body: ts.Expression,
  initial: ts.Expression,
): { readonly text: string; readonly what: string } | undefined {
  const { source, checker } = context
  const spreadsAccumulator = (node: ts.Node | undefined): boolean =>
    node !== undefined &&
    (ts.isSpreadAssignment(node) || ts.isSpreadElement(node)) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === accumulator
  const usable = (node: ts.Expression): boolean =>
    isPure(checker, node) && !mentions(node, accumulator)

  if (ts.isObjectLiteralExpression(body) && ts.isObjectLiteralExpression(initial)) {
    const [spread, added, ...others] = body.properties
    if (initial.properties.length > 0 || others.length > 0 || !spreadsAccumulator(spread))
      return undefined
    if (added === undefined || !ts.isPropertyAssignment(added)) return undefined
    if (!ts.isComputedPropertyName(added.name)) return undefined
    const key = added.name.expression
    if (
      !usable(key) ||
      !isPrimitive(checker.getTypeAtLocation(key)) ||
      !usable(added.initializer)
    ) {
      return undefined
    }
    const entry = `[${key.getText(source)}, ${added.initializer.getText(source)}]`
    return { text: `Object.fromEntries(${array}.map((${parameters}) => ${entry}))`, what: "object" }
  }
  if (ts.isArrayLiteralExpression(body) && ts.isArrayLiteralExpression(initial)) {
    const [spread, added, ...others] = body.elements
    if (initial.elements.length > 0 || others.length > 0 || !spreadsAccumulator(spread))
      return undefined
    if (added === undefined || ts.isSpreadElement(added) || !usable(added)) return undefined
    const text = added.getText(source)
    const value = ts.isObjectLiteralExpression(added) ? `(${text})` : text
    return { text: `${array}.map((${parameters}) => ${value})`, what: "array" }
  }
  return undefined
}

export const spreadInReduce: Rule = {
  id: "object/spread-in-reduce",
  description: "Builds an object or array once where a reduce copies it for every element.",
  languages: ["typescript", "javascript"],
  category: "copying",
  preconditions: [
    "The reduce starts from an empty literal and adds exactly one entry for each element.",
    "The key and the value have no side effects and do not read the accumulator.",
  ],
  constraints: [DENSE_ARRAYS, DECLARED_TYPES],
  validation: "Same keys in the same order, including names such as __proto__, and same values.",
  find(context) {
    const matches: RuleMatch[] = []
    walk(context, (node) => {
      const call = methodCall(node, "reduce")
      const [callback, initial] = call?.args ?? []
      if (call === undefined || callback === undefined || initial === undefined) return
      if (!isArray(context.checker, call.receiver)) return
      const fn = unwrap(callback)
      if (!ts.isArrowFunction(fn) || fn.modifiers !== undefined || ts.isBlock(fn.body)) return
      const [accumulator, ...rest] = fn.parameters
      if (accumulator === undefined || rest.length === 0 || rest.length > 2) return
      if (!fn.parameters.every((p) => ts.isIdentifier(p.name) && p.initializer === undefined))
        return
      const { source } = context
      const result = rewrite(
        context,
        call.receiver.getText(source),
        rest.map((p) => p.getText(source)).join(", "),
        accumulator.name.getText(source),
        stripCast(fn.body),
        stripCast(initial),
      )
      if (result === undefined) return
      matches.push({
        range: rangeOf(source, node),
        summary: `the ${result.what} built so far is copied again for every element`,
        forms: [
          {
            id: result.what === "object" ? "from-entries" : "map",
            edits: [{ start: node.getStart(source), end: node.getEnd(), text: result.text }],
          },
        ],
      })
    })
    return matches
  },
}
