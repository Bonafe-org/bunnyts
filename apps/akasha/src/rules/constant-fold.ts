/** Writes the result of arithmetic on number literals in place of the arithmetic. */
import ts from "typescript"
import { rangeOf } from "../analysis/tree.ts"
import type { TextEdit } from "../contracts/index.ts"
import type { Rule } from "./rule.ts"
import { unwrap } from "./syntax.ts"

function evaluate(node: ts.Expression): number | undefined {
  if (ts.isNumericLiteral(node)) return Number(node.text)
  if (ts.isParenthesizedExpression(node)) return evaluate(node.expression)
  if (!ts.isBinaryExpression(node)) return undefined
  const left = evaluate(node.left)
  const right = evaluate(node.right)
  if (left === undefined || right === undefined) return undefined
  switch (node.operatorToken.kind) {
    case ts.SyntaxKind.PlusToken:
      return left + right
    case ts.SyntaxKind.MinusToken:
      return left - right
    case ts.SyntaxKind.AsteriskToken:
      return left * right
    case ts.SyntaxKind.SlashToken:
      return left / right
    default:
      return undefined
  }
}

export const constantFold: Rule = {
  id: "constant/fold",
  description: "Computes arithmetic on number literals ahead of time.",
  languages: ["typescript", "javascript"],
  category: "constant-folding",
  preconditions: ["Every operand is a number literal and the result is finite and not negative."],
  constraints: [],
  validation: "Same result for generated inputs.",
  find(context) {
    const { source } = context
    const edits: TextEdit[] = []
    let first: ts.Node | undefined
    const visit = (node: ts.Node): void => {
      const inner = ts.isParenthesizedExpression(node) ? unwrap(node) : node
      const isArithmetic = ts.isBinaryExpression(inner)
      const value = isArithmetic ? evaluate(inner) : undefined
      if (value !== undefined && Number.isFinite(value) && !Object.is(value, -0) && value >= 0) {
        first ??= node
        edits.push({ start: node.getStart(source), end: node.getEnd(), text: String(value) })
        return
      }
      ts.forEachChild(node, visit)
    }
    if (context.fn.body !== undefined) visit(context.fn.body)
    if (first === undefined) return []
    return [
      {
        range: rangeOf(source, first),
        summary: "the result of this arithmetic is already known",
        forms: [{ id: "literal", edits }],
      },
    ]
  },
}
