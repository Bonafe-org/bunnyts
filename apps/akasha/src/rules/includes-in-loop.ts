/** Looks values up in a Set where a loop searches the same array again and again. */
import ts from "typescript"
import { rangeOf } from "../analysis/tree.ts"
import type { TextEdit } from "../contracts/index.ts"
import type { Rule, RuleContext, RuleMatch } from "./rule.ts"
import { DECLARED_TYPES, freshNames, isArray, methodCall, walk } from "./syntax.ts"

const MUTATORS = new Set([
  "copyWithin",
  "fill",
  "pop",
  "push",
  "reverse",
  "shift",
  "sort",
  "splice",
  "unshift",
])
/** Methods that run their callback once per element and hand the array to nobody else. */
const ITERATORS = new Set([
  "every",
  "filter",
  "find",
  "findIndex",
  "findLast",
  "flatMap",
  "forEach",
  "map",
  "reduce",
  "some",
])
const READS = new Set([...ITERATORS, "at", "includes", "indexOf", "join", "length", "slice"])

const isLoop = (node: ts.Node): boolean =>
  ts.isForStatement(node) ||
  ts.isForOfStatement(node) ||
  ts.isForInStatement(node) ||
  ts.isWhileStatement(node) ||
  ts.isDoStatement(node)

/** The outermost loop or iterating callback around `node`, inside the function. */
function outerLoop(context: RuleContext, node: ts.Node): ts.Node | undefined {
  let found: ts.Node | undefined
  for (let at = node.parent; at !== undefined && at !== context.fn; at = at.parent) {
    if (isLoop(at)) found = at
    else if (
      (ts.isArrowFunction(at) || ts.isFunctionExpression(at)) &&
      ts.isCallExpression(at.parent)
    ) {
      const callee = at.parent.expression
      if (ts.isPropertyAccessExpression(callee) && ITERATORS.has(callee.name.text))
        found = at.parent
    }
  }
  return found
}

/** True when nothing in the function could change the array while the loop runs. */
function staysTheSame(context: RuleContext, array: ts.Symbol): boolean {
  const { checker } = context
  const isLocalLiteral = (target: ts.Expression): boolean => {
    const declaration = checker.getSymbolAtLocation(target)?.valueDeclaration
    return (
      declaration !== undefined &&
      ts.isVariableDeclaration(declaration) &&
      declaration.initializer !== undefined &&
      ts.isArrayLiteralExpression(declaration.initializer)
    )
  }
  let same = true
  walk(context, (node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const { name, expression } = node.expression
      // Another name could be the same array, unless it is a list made right here.
      if (MUTATORS.has(name.text) && !isLocalLiteral(expression)) same = false
    }
    if (ts.isBinaryExpression(node) && ts.isElementAccessExpression(node.left)) {
      const assigns = node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment
      const ends = node.operatorToken.kind <= ts.SyntaxKind.LastAssignment
      if (assigns && ends && isArray(checker, node.left.expression)) same = false
    }
    if (!ts.isIdentifier(node) || checker.getSymbolAtLocation(node) !== array) return
    const parent = node.parent
    const isRead = ts.isPropertyAccessExpression(parent) && READS.has(parent.name.text)
    const isIndexed = ts.isElementAccessExpression(parent) && parent.expression === node
    const isLooped = ts.isForOfStatement(parent) && parent.expression === node
    const isDeclared = ts.isVariableDeclaration(parent) && parent.name === node
    if (!isRead && !isIndexed && !isLooped && !isDeclared) same = false
  })
  return same
}

/** Edits that define `name` as a set of the array, as soon as the array exists. */
function defineSet(
  context: RuleContext,
  declaration: ts.Declaration,
  array: string,
  name: string,
): TextEdit[] | undefined {
  const { fn, source } = context
  if (fn.body === undefined) return undefined
  const definition = `const ${name} = new Set(${array})`
  if (ts.isParameter(declaration) && declaration.parent === fn) {
    if (!ts.isBlock(fn.body)) {
      const [start, end] = [fn.body.getStart(source), fn.body.getEnd()]
      return [
        { start, end: start, text: `{\n  ${definition}\n  return ` },
        { start: end, end, text: "\n}" },
      ]
    }
    const [first] = fn.body.statements
    if (first === undefined) return undefined
    return [insertBefore(source, first, definition)]
  }
  if (!ts.isVariableDeclaration(declaration)) return undefined
  const statement = declaration.parent.parent
  if ((declaration.parent.flags & ts.NodeFlags.Const) === 0) return undefined
  if (!ts.isVariableStatement(statement) || !ts.isBlock(statement.parent)) return undefined
  const following = statement.parent.statements[statement.parent.statements.indexOf(statement) + 1]
  return following === undefined ? undefined : [insertBefore(source, following, definition)]
}

function insertBefore(source: ts.SourceFile, statement: ts.Statement, text: string): TextEdit {
  const start = statement.getStart(source)
  const indent = /[ \t]*$/.exec(source.text.slice(0, start))?.[0] ?? ""
  const semi = statement.getText(source).endsWith(";") ? ";" : ""
  return { start, end: start, text: `${text}${semi}\n${indent}` }
}

export const includesInLoop: Rule = {
  id: "collection/includes-in-loop",
  description: "Builds a Set once where a loop calls includes on the same array.",
  languages: ["typescript", "javascript"],
  category: "data-structure",
  preconditions: [
    "The array is a parameter or a const declared before the loop.",
    "Nothing in the function changes it, renames it or passes it on.",
  ],
  constraints: [DECLARED_TYPES],
  validation: "Same result for generated inputs, including NaN, which both lookups find.",
  find(context) {
    const { checker, source } = context
    const uses = new Map<ts.Symbol, ts.CallExpression[]>()
    walk(context, (node) => {
      const call = methodCall(node, "includes")
      if (call === undefined || call.args.length !== 1 || !ts.isIdentifier(call.receiver)) return
      if (!isArray(checker, call.receiver)) return
      const symbol = checker.getSymbolAtLocation(call.receiver)
      const declaration = symbol?.valueDeclaration
      const loop = outerLoop(context, node)
      if (symbol === undefined || declaration === undefined || loop === undefined) return
      if (declaration.pos >= loop.pos) return
      uses.set(symbol, [...(uses.get(symbol) ?? []), node as ts.CallExpression])
    })
    const matches: RuleMatch[] = []
    const fresh = freshNames(context)
    for (const [symbol, calls] of uses) {
      const [first] = calls
      if (first === undefined || !staysTheSame(context, symbol)) continue
      const name = fresh.declare(`${symbol.name}Set`, first)
      const definition = defineSet(context, symbol.valueDeclaration!, symbol.name, name)
      if (definition === undefined) continue
      const lookups = calls.map((call) => {
        const callee = call.expression as ts.PropertyAccessExpression
        return { start: callee.getStart(source), end: callee.getEnd(), text: `${name}.has` }
      })
      matches.push({
        range: rangeOf(source, first),
        summary: `${symbol.name} is searched from the start for every element of the loop`,
        forms: [{ id: "set", edits: [...definition, ...lookups] }],
      })
    }
    return matches
  },
}
