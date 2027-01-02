/**
 * Decides whether an expression can be moved or run in another order without anyone noticing.
 * It knows a short list of harmless constructs and says no to everything else.
 */
import ts from "typescript"

const PRIMITIVE =
  ts.TypeFlags.NumberLike |
  ts.TypeFlags.StringLike |
  ts.TypeFlags.BooleanLike |
  ts.TypeFlags.Undefined |
  ts.TypeFlags.Null

/** String methods that change nothing and do not throw for arguments of the declared types. */
const STRING_METHODS = new Set([
  "at",
  "charAt",
  "charCodeAt",
  "endsWith",
  "includes",
  "indexOf",
  "lastIndexOf",
  "slice",
  "startsWith",
  "substring",
  "toLowerCase",
  "toUpperCase",
  "trim",
  "trimEnd",
  "trimStart",
])
const CONVERSIONS = new Set(["Number", "String", "Boolean"])

export function isPrimitive(type: ts.Type): boolean {
  if (type.isUnion()) return type.types.every(isPrimitive)
  return (type.flags & PRIMITIVE) !== 0
}

/** Numbers only, or strings only: `+` on a mix is harmless too, but on objects it calls their code. */
const arithmetic = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.PlusToken,
  ts.SyntaxKind.MinusToken,
  ts.SyntaxKind.AsteriskToken,
  ts.SyntaxKind.SlashToken,
  ts.SyntaxKind.PercentToken,
  ts.SyntaxKind.AsteriskAsteriskToken,
  ts.SyntaxKind.LessThanToken,
  ts.SyntaxKind.LessThanEqualsToken,
  ts.SyntaxKind.GreaterThanToken,
  ts.SyntaxKind.GreaterThanEqualsToken,
  ts.SyntaxKind.AmpersandToken,
  ts.SyntaxKind.BarToken,
  ts.SyntaxKind.CaretToken,
  ts.SyntaxKind.LessThanLessThanToken,
  ts.SyntaxKind.GreaterThanGreaterThanToken,
  ts.SyntaxKind.GreaterThanGreaterThanGreaterThanToken,
])
const comparison = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.AmpersandAmpersandToken,
  ts.SyntaxKind.BarBarToken,
  ts.SyntaxKind.QuestionQuestionToken,
])

function isGlobal(checker: ts.TypeChecker, name: ts.Identifier): boolean {
  const declarations = checker.getSymbolAtLocation(name)?.declarations ?? []
  return declarations.length > 0 && declarations.every((d) => d.getSourceFile().isDeclarationFile)
}

/** True for a read that cannot run code: a declared data property of a value that is always there. */
function isPlainRead(checker: ts.TypeChecker, node: ts.PropertyAccessExpression): boolean {
  const owner = checker.getTypeAtLocation(node.expression)
  const mayBeMissing =
    ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.Null | ts.TypeFlags.Undefined
  const parts = owner.isUnion() ? owner.types : [owner]
  if (parts.some((part) => (part.flags & mayBeMissing) !== 0)) return false
  const symbol = checker.getSymbolAtLocation(node.name)
  return symbol !== undefined && (symbol.flags & ts.SymbolFlags.Accessor) === 0
}

export function isPure(checker: ts.TypeChecker, node: ts.Expression): boolean {
  const pure = (child: ts.Expression): boolean => isPure(checker, child)
  const primitive = (child: ts.Expression): boolean => isPrimitive(checker.getTypeAtLocation(child))

  if (ts.isParenthesizedExpression(node)) return pure(node.expression)
  if (ts.isAsExpression(node) || ts.isNonNullExpression(node) || ts.isSatisfiesExpression(node)) {
    return pure(node.expression)
  }
  if (
    ts.isNumericLiteral(node) ||
    ts.isStringLiteralLike(node) ||
    ts.isIdentifier(node) ||
    node.kind === ts.SyntaxKind.TrueKeyword ||
    node.kind === ts.SyntaxKind.FalseKeyword ||
    node.kind === ts.SyntaxKind.NullKeyword
  ) {
    return true
  }
  if (ts.isPropertyAccessExpression(node))
    return isPlainRead(checker, node) && pure(node.expression)
  if (ts.isElementAccessExpression(node)) {
    const owner = checker.getTypeAtLocation(node.expression)
    const indexed = checker.isArrayType(owner) || checker.isTupleType(owner)
    return (
      indexed &&
      pure(node.expression) &&
      pure(node.argumentExpression) &&
      primitive(node.argumentExpression)
    )
  }
  if (ts.isTemplateExpression(node)) {
    return node.templateSpans.every((s) => pure(s.expression) && primitive(s.expression))
  }
  if (ts.isPrefixUnaryExpression(node)) {
    if (node.operator === ts.SyntaxKind.ExclamationToken) return pure(node.operand)
    const changes =
      node.operator === ts.SyntaxKind.PlusPlusToken ||
      node.operator === ts.SyntaxKind.MinusMinusToken
    return !changes && pure(node.operand) && primitive(node.operand)
  }
  if (ts.isConditionalExpression(node)) {
    return pure(node.condition) && pure(node.whenTrue) && pure(node.whenFalse)
  }
  if (ts.isBinaryExpression(node)) {
    const operator = node.operatorToken.kind
    if (!pure(node.left) || !pure(node.right)) return false
    if (comparison.has(operator)) return true
    return arithmetic.has(operator) && primitive(node.left) && primitive(node.right)
  }
  if (ts.isArrayLiteralExpression(node)) {
    return node.elements.every((e) => !ts.isSpreadElement(e) && pure(e))
  }
  if (ts.isObjectLiteralExpression(node)) {
    return node.properties.every(
      (p) =>
        ts.isShorthandPropertyAssignment(p) ||
        (ts.isPropertyAssignment(p) &&
          (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) &&
          pure(p.initializer)),
    )
  }
  if (ts.isCallExpression(node)) {
    if (node.questionDotToken !== undefined) return false
    if (!node.arguments.every((a) => pure(a) && primitive(a))) return false
    const callee = node.expression
    if (ts.isIdentifier(callee)) return CONVERSIONS.has(callee.text) && isGlobal(checker, callee)
    if (!ts.isPropertyAccessExpression(callee)) return false
    if (ts.isIdentifier(callee.expression) && callee.expression.text === "Math") {
      return isGlobal(checker, callee.expression) && callee.name.text !== "random"
    }
    const owner = checker.getTypeAtLocation(callee.expression)
    return (
      (owner.flags & ts.TypeFlags.StringLike) !== 0 &&
      STRING_METHODS.has(callee.name.text) &&
      pure(callee.expression)
    )
  }
  return false
}
