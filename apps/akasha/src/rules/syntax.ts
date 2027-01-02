/** Helpers the rules share: recognizing callbacks and array calls, and writing a loop in place. */
import ts from "typescript"
import { isPure } from "../analysis/purity.ts"
import type { TextEdit } from "../contracts/index.ts"
import type { RuleContext } from "./rule.ts"

/** An inline callback whose whole body is one harmless expression. */
export interface Callback {
  readonly params: readonly ts.Identifier[]
  readonly body: ts.Expression
}

export const DENSE_ARRAYS = "Arrays have no holes."
export const DECLARED_TYPES = "Arguments match their declared types at run time."

export function unwrap(node: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(node) ? unwrap(node.expression) : node
}

export function isArray(checker: ts.TypeChecker, node: ts.Expression): boolean {
  const type = checker.getTypeAtLocation(node)
  return checker.isArrayType(type) || checker.isTupleType(type)
}

/** Reads `callback` when it takes at most `maxParams` plain parameters and its body is pure. */
export function readCallback(
  context: RuleContext,
  callback: ts.Expression | undefined,
  maxParams: number,
): Callback | undefined {
  if (callback === undefined) return undefined
  const fn = unwrap(callback)
  if (!ts.isArrowFunction(fn) || fn.modifiers !== undefined) return undefined
  if (fn.parameters.length > maxParams) return undefined
  const params: ts.Identifier[] = []
  for (const p of fn.parameters) {
    if (!ts.isIdentifier(p.name) || p.initializer !== undefined || p.dotDotDotToken)
      return undefined
    params.push(p.name)
  }
  let body: ts.Expression | undefined
  if (ts.isBlock(fn.body)) {
    const only = fn.body.statements.length === 1 ? fn.body.statements[0] : undefined
    if (only !== undefined && ts.isReturnStatement(only)) body = only.expression
  } else body = fn.body
  if (body === undefined || !isPure(context.checker, body)) return undefined
  return { params, body }
}

export function usesParam(context: RuleContext, callback: Callback, index: number): boolean {
  const param = callback.params[index]
  return param !== undefined && references(context, callback.body, param).length > 0
}

function references(context: RuleContext, body: ts.Node, param: ts.Identifier): ts.Identifier[] {
  const wanted = context.checker.getSymbolAtLocation(param)
  const found: ts.Identifier[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && node.text === param.text) {
      const symbol = ts.isShorthandPropertyAssignment(node.parent)
        ? context.checker.getShorthandAssignmentValueSymbol(node.parent)
        : context.checker.getSymbolAtLocation(node)
      if (symbol === wanted) found.push(node)
    }
    ts.forEachChild(node, visit)
  }
  visit(body)
  return found
}

/** The callback's body as text, with each parameter written as the given expression. */
export function renderBody(
  context: RuleContext,
  callback: Callback,
  replacements: readonly (string | undefined)[],
): string {
  const { source } = context
  const start = callback.body.getStart(source)
  const edits: TextEdit[] = []
  callback.params.forEach((param, i) => {
    const replacement = replacements[i]
    if (replacement === undefined || replacement === param.text) return
    for (const use of references(context, callback.body, param)) {
      const shorthand = ts.isShorthandPropertyAssignment(use.parent)
      edits.push({
        start: use.getStart(source) - start,
        end: use.getEnd() - start,
        text: shorthand ? `${param.text}: ${replacement}` : replacement,
      })
    }
  })
  let text = callback.body.getText(source)
  for (const e of edits.sort((a, b) => b.start - a.start)) {
    text = text.slice(0, e.start) + e.text + text.slice(e.end)
  }
  return text
}

/** Gives names that appear nowhere in the function, nor in front of it in another rewrite. */
export interface FreshNames {
  /** A name inside a loop or a callback. */
  (wanted: string): string
  /** A name declared in front of `place`, where a rewrite of another place may declare one too. */
  readonly declare: (wanted: string, place: ts.Node) => string
}

export function freshNames(context: RuleContext): FreshNames {
  const taken = new Set<string>()
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node)) taken.add(node.text)
    ts.forEachChild(node, visit)
  }
  visit(context.fn)
  const pick = (wanted: string, place?: number): string => {
    const isFree = (name: string) =>
      !taken.has(name) && (context.declared.get(name) ?? place) === place
    let name = wanted
    for (let i = 2; !isFree(name); i++) name = `${wanted}${i}`
    taken.add(name)
    return name
  }
  const declare = (wanted: string, place: ts.Node): string => {
    const name = pick(wanted, place.pos)
    context.declared.set(name, place.pos)
    return name
  }
  return Object.assign((wanted: string) => pick(wanted), { declare })
}

/** Where an expression's value goes, when a statement can be put in front of it. */
export interface Place {
  /** The variable the value is stored in, when there is one. */
  readonly name?: string
  readonly annotation?: string
  /** Replaces the statement with these lines, ending with the value's use. */
  write(lines: readonly string[], value: string): TextEdit
}

export function placeOf(context: RuleContext, expression: ts.Expression): Place | undefined {
  const { source } = context
  let node: ts.Node = expression
  while (ts.isParenthesizedExpression(node.parent)) node = node.parent
  const parent = node.parent
  const indentAt = (at: ts.Node): string => {
    const start = at.getStart(source)
    const line = source.text.slice(source.text.lastIndexOf("\n", start - 1) + 1, start)
    return /^\s*/.exec(line)?.[0] ?? ""
  }
  const unit = source.text.includes("\n\t") ? "\t" : "  "

  if (ts.isReturnStatement(parent) && ts.isBlock(parent.parent)) {
    const indent = indentAt(parent)
    const semi = parent.getText(source).endsWith(";") ? ";" : ""
    return {
      write: (lines, value) => ({
        start: parent.getStart(source),
        end: parent.getEnd(),
        text: layout([...lines, `return ${value}`], indent, unit, semi),
      }),
    }
  }
  if (ts.isArrowFunction(parent) && parent.body === node) {
    const indent = indentAt(parent)
    const bodyStart = node.getStart(source)
    const arrowEnd = parent.equalsGreaterThanToken.getEnd()
    // The body may start on the next line; the block starts on the arrow's own.
    const onlySpace = source.text.slice(arrowEnd, bodyStart).trim() === ""
    return {
      write: (lines, value) => ({
        start: onlySpace ? arrowEnd : bodyStart,
        end: node.getEnd(),
        text: `${onlySpace ? " " : ""}{\n${indent}${unit}${layout([...lines, `return ${value}`], indent + unit, unit, "")}\n${indent}}`,
      }),
    }
  }
  if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) {
    const list = parent.parent
    const statement = list.parent
    if (!ts.isVariableDeclarationList(list) || list.declarations.length !== 1) return undefined
    if (!ts.isVariableStatement(statement) || !ts.isBlock(statement.parent)) return undefined
    if ((list.flags & ts.NodeFlags.Const) === 0) return undefined
    const name = parent.name.text
    const annotation = parent.type?.getText(source)
    const indent = indentAt(statement)
    const semi = statement.getText(source).endsWith(";") ? ";" : ""
    const typed = annotation === undefined ? name : `${name}: ${annotation}`
    return {
      name,
      ...(annotation !== undefined && { annotation }),
      write: (lines, value) => ({
        start: statement.getStart(source),
        end: statement.getEnd(),
        text: layout(
          value === name ? lines : [...lines, `const ${typed} = ${value}`],
          indent,
          unit,
          semi,
        ),
      }),
    }
  }
  return undefined
}

/** Joins lines whose own nesting is marked with leading tabs, in the file's indentation. */
function layout(lines: readonly string[], indent: string, unit: string, semi: string): string {
  return lines
    .map((line, i) => {
      const depth = /^\t*/.exec(line)?.[0].length ?? 0
      const text = line.slice(depth)
      const ends = /[{}]$/.test(text) && !/^(?:const|let|return|if \(.*\) \w+\.push)/.test(text)
      return (i === 0 ? "" : indent) + unit.repeat(depth) + text + (ends ? "" : semi)
    })
    .join("\n")
}

/** A type as source text, or undefined when it could only be written with an import. */
export function typeText(context: RuleContext, type: ts.Type): string | undefined {
  const text = context.checker.typeToString(type, context.fn, ts.TypeFormatFlags.NoTruncation)
  return text.includes("import(") ? undefined : text
}

export const isTypeScript = (source: ts.SourceFile): boolean =>
  /\.[mc]?tsx?$/i.test(source.fileName)

/** Calls `visit` for every node inside the function. */
export function walk(context: RuleContext, visit: (node: ts.Node) => void): void {
  const step = (node: ts.Node): void => {
    visit(node)
    ts.forEachChild(node, step)
  }
  if (context.fn.body !== undefined) step(context.fn.body)
}

/** The parts of `receiver.method(arguments)`, when `node` is exactly that. */
export function methodCall(
  node: ts.Node,
  method: string,
): { readonly receiver: ts.Expression; readonly args: ts.NodeArray<ts.Expression> } | undefined {
  if (!ts.isCallExpression(node) || node.questionDotToken !== undefined) return undefined
  const callee = node.expression
  if (!ts.isPropertyAccessExpression(callee) || callee.questionDotToken !== undefined)
    return undefined
  return callee.name.text === method
    ? { receiver: callee.expression, args: node.arguments }
    : undefined
}
