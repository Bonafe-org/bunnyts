/** Finds the functions of a file, what they look like from outside, and what they call. */
import ts from "typescript"
import type { FunctionInfo } from "../contracts/index.ts"
import { sha256 } from "../hash.ts"
import { rangeOf } from "./tree.ts"

export type FunctionNode =
  ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression | ts.MethodDeclaration

export interface FoundFunction {
  readonly name: string
  readonly node: FunctionNode
  /** The whole declaration: for `const f = () => …` the variable, not only the arrow. */
  readonly declaration: ts.Node
  readonly exported: boolean
  readonly notTargetable?: string
}

const TYPE_FORMAT = ts.TypeFormatFlags.NoTruncation

const hasModifier = (node: ts.Node, kind: ts.SyntaxKind): boolean =>
  ts.canHaveModifiers(node) && (ts.getModifiers(node)?.some((m) => m.kind === kind) ?? false)

/** Functions declared at the top level of a file, and the methods of its classes. */
export function findFunctions(source: ts.SourceFile): FoundFunction[] {
  const found: FoundFunction[] = []
  const exportedLater = new Set<string>()
  const targetable = (node: FunctionNode): { notTargetable?: string } =>
    node.asteriskToken === undefined ? {} : { notTargetable: "it is a generator" }

  for (const statement of source.statements) {
    const exported = hasModifier(statement, ts.SyntaxKind.ExportKeyword)
    if (ts.isExportDeclaration(statement) && statement.moduleSpecifier === undefined) {
      if (statement.exportClause !== undefined && ts.isNamedExports(statement.exportClause)) {
        for (const e of statement.exportClause.elements) {
          exportedLater.add((e.propertyName ?? e.name).text)
        }
      }
    } else if (ts.isFunctionDeclaration(statement) && statement.body !== undefined) {
      const name = statement.name?.text
      if (name === undefined) continue
      found.push({
        name,
        node: statement,
        declaration: statement,
        exported,
        ...targetable(statement),
      })
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        const value = declaration.initializer
        if (!ts.isIdentifier(declaration.name) || value === undefined) continue
        if (!ts.isArrowFunction(value) && !ts.isFunctionExpression(value)) continue
        found.push({
          name: declaration.name.text,
          node: value,
          declaration:
            statement.declarationList.declarations.length === 1 ? statement : declaration,
          exported,
          ...targetable(value),
        })
      }
    } else if (ts.isClassDeclaration(statement) && statement.name !== undefined) {
      for (const member of statement.members) {
        if (!ts.isMethodDeclaration(member) || member.body === undefined) continue
        found.push({
          name: `${statement.name.text}.${member.name.getText(source)}`,
          node: member,
          declaration: member,
          exported,
          notTargetable: "it is a method, and experiments need a function that stands alone",
        })
      }
    }
  }
  return found.map((f) => (exportedLater.has(f.name) ? { ...f, exported: true } : f))
}

/**
 * A hash of the code without comments, layout and optional semicolons, so reformatting does not
 * change it.
 */
export function shapeHash(source: ts.SourceFile, node: ts.Node): string {
  const parts: string[] = []
  const visit = (at: ts.Node): void => {
    if (ts.isJSDoc(at)) return
    if (at.kind === ts.SyntaxKind.SemicolonToken && !ts.isForStatement(at.parent)) return
    const children = at.getChildren(source)
    if (children.length === 0) {
      parts.push(at.getText(source))
      return
    }
    // The kinds keep two statements apart when the semicolon between them is gone.
    parts.push(`(${at.kind}`)
    children.forEach(visit)
    parts.push(")")
  }
  visit(node)
  return sha256(parts.join("\n"))
}

export function signatureText(checker: ts.TypeChecker, node: FunctionNode): string {
  const signature = checker.getSignatureFromDeclaration(node)
  return signature === undefined ? "" : checker.signatureToString(signature, undefined, TYPE_FORMAT)
}

/** `idOf` names a declaration of the project, or gives undefined for anything else. */
export function describeFunction(
  source: ts.SourceFile,
  checker: ts.TypeChecker,
  file: string,
  found: FoundFunction,
  idOf: (declaration: ts.Node) => string | undefined,
): FunctionInfo {
  const calls = new Set<string>()
  const externalCalls = new Set<string>()
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const callee = ts.isPropertyAccessExpression(node.expression)
        ? node.expression.name
        : node.expression
      let symbol = checker.getSymbolAtLocation(callee)
      if (symbol !== undefined && symbol.flags & ts.SymbolFlags.Alias) {
        symbol = checker.getAliasedSymbol(symbol)
      }
      const id = symbol?.declarations?.map(idOf).find((known) => known !== undefined)
      if (id !== undefined) calls.add(id)
      else externalCalls.add(callee.getText(source).slice(0, 80))
    }
    ts.forEachChild(node, visit)
  }
  if (found.node.body !== undefined) visit(found.node.body)
  return {
    id: `${file}#${found.name}`,
    file,
    name: found.name,
    exported: found.exported,
    async: hasModifier(found.node, ts.SyntaxKind.AsyncKeyword),
    signature: signatureText(checker, found.node),
    range: rangeOf(source, found.declaration),
    shapeHash: shapeHash(source, found.declaration),
    calls: [...calls].sort(),
    externalCalls: [...externalCalls].sort(),
    ...(found.notTargetable !== undefined && { notTargetable: found.notTargetable }),
  }
}
