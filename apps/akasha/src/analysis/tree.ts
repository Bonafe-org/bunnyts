/** Turns a TypeScript syntax tree into plain data that can be stored or drawn. */
import ts from "typescript"
import type { AstNode, SourceRange } from "../contracts/index.ts"

export function rangeOf(source: ts.SourceFile, node: ts.Node): SourceRange {
  const start = node.getStart(source)
  const from = source.getLineAndCharacterOfPosition(start)
  const to = source.getLineAndCharacterOfPosition(node.getEnd())
  return {
    start,
    end: node.getEnd(),
    line: from.line + 1,
    column: from.character + 1,
    endLine: to.line + 1,
  }
}

function labelOf(node: ts.Node, source: ts.SourceFile): string | undefined {
  if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) return node.text
  if (ts.isStringLiteralLike(node)) return JSON.stringify(node.text)
  if (ts.isNumericLiteral(node) || ts.isBigIntLiteral(node)) return node.text
  if (ts.isBinaryExpression(node)) return node.operatorToken.getText(source)
  if (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) {
    return ts.tokenToString(node.operator)
  }
  if (ts.isPropertyAccessExpression(node)) return `.${node.name.text}`
  if (ts.isCallExpression(node)) return `${node.expression.getText(source).split("\n").at(-1)}()`
  if (ts.isFunctionDeclaration(node) || ts.isVariableDeclaration(node) || ts.isParameter(node)) {
    return node.name?.getText(source)
  }
  return undefined
}

/** The kind's own name: some kinds share a number with a `First…` or `Last…` marker. */
function kindName(kind: ts.SyntaxKind): string {
  if (kind === ts.SyntaxKind.NumericLiteral) return "NumericLiteral"
  if (kind === ts.SyntaxKind.VariableStatement) return "VariableStatement"
  return ts.SyntaxKind[kind]
}

/** `maxNodes` bounds the whole tree; past it, children are left out. */
export function toTree(source: ts.SourceFile, root: ts.Node, maxNodes = 5000): AstNode {
  let left = maxNodes
  const visit = (node: ts.Node): AstNode => {
    left--
    const children: AstNode[] = []
    ts.forEachChild(node, (child) => {
      if (left > 0) children.push(visit(child))
    })
    const label = labelOf(node, source)
    return {
      kind: kindName(node.kind),
      ...(label !== undefined && { label: label.slice(0, 80) }),
      range: rangeOf(source, node),
      children,
    }
  }
  return visit(root)
}
