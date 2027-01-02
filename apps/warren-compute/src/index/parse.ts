/**
 * Reads one TypeScript or JavaScript file with the TypeScript compiler's parser and
 * returns what it declares and what it imports. Nothing is type-checked or executed.
 */
import {
  type EdgeKind,
  MAX_EDGES_PER_FILE,
  MAX_SYMBOLS_PER_FILE,
  type SymbolKind,
} from "bunny-warren/repository"
import ts from "typescript"

export interface ParsedSymbol {
  readonly name: string
  readonly kind: SymbolKind
  readonly exported: boolean
  readonly startLine: number
  readonly endLine: number
  readonly signatureHash?: string
}

export interface ParsedImport {
  readonly specifier: string
  readonly kind: EdgeKind
}

export interface ParsedFile {
  readonly symbols: readonly ParsedSymbol[]
  readonly imports: readonly ParsedImport[]
  /** True when the file had more symbols or imports than one file may store. */
  readonly truncated: boolean
}

const MAX_NAME_CHARS = 200
const MAX_SPECIFIER_CHARS = 500
const CONTROL = /\p{Cc}/u

function scriptKind(path: string): ts.ScriptKind {
  const lower = path.toLowerCase()
  if (lower.endsWith(".tsx")) return ts.ScriptKind.TSX
  if (lower.endsWith(".jsx")) return ts.ScriptKind.JSX
  if (/\.[mc]?js$/.test(lower)) return ts.ScriptKind.JS
  return ts.ScriptKind.TS
}

const storable = (text: string, max: number): boolean =>
  text.length > 0 && text.length <= max && !CONTROL.test(text)

function has(node: ts.Node, kind: ts.SyntaxKind): boolean {
  return ts.canHaveModifiers(node) && (ts.getModifiers(node)?.some((m) => m.kind === kind) ?? false)
}

function sha256(text: string): string {
  return new Bun.CryptoHasher("sha256").update(text).digest("hex")
}

/** Parses `text` as the file at `path`. A file with syntax errors still yields what parsed. */
export function parseSource(path: string, text: string): ParsedFile {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, false, scriptKind(path))
  const printer = ts.createPrinter({ removeComments: true, omitTrailingSemicolon: true })
  const symbols: ParsedSymbol[] = []
  const imports = new Map<string, ParsedImport>()
  /** Names a separate `export { a, b }` makes public. */
  const exportedLater = new Set<string>()
  let truncated = false

  const line = (position: number): number => source.getLineAndCharacterOfPosition(position).line + 1

  /** A hash of the declaration with comments and layout removed, so copies compare equal. */
  const shape = (node: ts.Node): string =>
    sha256(printer.printNode(ts.EmitHint.Unspecified, node, source))

  const declare = (
    name: string,
    kind: SymbolKind,
    node: ts.Node,
    exported: boolean,
    hashed?: ts.Node,
  ): void => {
    if (!storable(name, MAX_NAME_CHARS)) return
    if (symbols.length >= MAX_SYMBOLS_PER_FILE) {
      truncated = true
      return
    }
    symbols.push({
      name,
      kind,
      exported,
      startLine: line(node.getStart(source)),
      endLine: line(node.getEnd()),
      ...(hashed !== undefined && { signatureHash: shape(hashed) }),
    })
  }

  const depend = (specifier: string, kind: EdgeKind): void => {
    if (!storable(specifier, MAX_SPECIFIER_CHARS)) return
    const key = `${kind}\0${specifier}`
    if (imports.has(key)) return
    if (imports.size >= MAX_EDGES_PER_FILE) {
      truncated = true
      return
    }
    imports.set(key, { specifier, kind })
  }

  const memberName = (name: ts.PropertyName | undefined): string | undefined =>
    name !== undefined && (ts.isIdentifier(name) || ts.isStringLiteral(name))
      ? name.text
      : undefined

  const members = (owner: string, node: ts.ClassDeclaration, exported: boolean): void => {
    for (const member of node.members) {
      if (has(member, ts.SyntaxKind.PrivateKeyword)) continue
      const name = memberName(member.name)
      if (name === undefined) continue
      if (ts.isMethodDeclaration(member)) declare(`${owner}.${name}`, "method", member, exported)
      else if (
        ts.isPropertyDeclaration(member) ||
        ts.isGetAccessorDeclaration(member) ||
        ts.isSetAccessorDeclaration(member)
      ) {
        declare(`${owner}.${name}`, "property", member, exported)
      }
    }
  }

  for (const statement of source.statements) {
    const exported = has(statement, ts.SyntaxKind.ExportKeyword)
    const named = (node: { name?: ts.Identifier }): string =>
      node.name?.text ?? (has(statement, ts.SyntaxKind.DefaultKeyword) ? "default" : "")

    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      const typeOnly = statement.importClause?.isTypeOnly ?? false
      depend(statement.moduleSpecifier.text, typeOnly ? "type" : "import")
    } else if (ts.isExportDeclaration(statement)) {
      if (statement.moduleSpecifier !== undefined) {
        if (ts.isStringLiteral(statement.moduleSpecifier)) {
          depend(statement.moduleSpecifier.text, "reexport")
        }
      } else if (
        statement.exportClause !== undefined &&
        ts.isNamedExports(statement.exportClause)
      ) {
        for (const element of statement.exportClause.elements) {
          exportedLater.add((element.propertyName ?? element.name).text)
        }
      }
    } else if (
      ts.isImportEqualsDeclaration(statement) &&
      ts.isExternalModuleReference(statement.moduleReference) &&
      ts.isStringLiteral(statement.moduleReference.expression)
    ) {
      depend(statement.moduleReference.expression.text, "import")
    } else if (ts.isFunctionDeclaration(statement)) {
      declare(named(statement), "function", statement, exported, statement)
    } else if (ts.isClassDeclaration(statement)) {
      const name = named(statement)
      declare(name, "class", statement, exported, statement)
      if (name !== "") members(name, statement, exported)
    } else if (ts.isInterfaceDeclaration(statement)) {
      declare(statement.name.text, "interface", statement, exported, statement)
    } else if (ts.isTypeAliasDeclaration(statement)) {
      declare(statement.name.text, "type", statement, exported, statement)
    } else if (ts.isEnumDeclaration(statement)) {
      declare(statement.name.text, "enum", statement, exported, statement)
    } else if (ts.isModuleDeclaration(statement) && ts.isIdentifier(statement.name)) {
      declare(statement.name.text, "namespace", statement, exported)
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name)) continue
        const value = declaration.initializer
        const callable =
          value !== undefined && (ts.isArrowFunction(value) || ts.isFunctionExpression(value))
        declare(
          declaration.name.text,
          callable ? "function" : "variable",
          declaration,
          exported,
          callable ? declaration : undefined,
        )
      }
    }
  }

  // `import("x")` and `require("x")` can sit anywhere, so the whole tree is walked for them.
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && node.arguments.length >= 1) {
      const [first] = node.arguments
      const dynamic =
        node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === "require")
      if (dynamic && first !== undefined && ts.isStringLiteralLike(first)) {
        depend(first.text, "dynamic")
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)

  return {
    symbols: symbols.map((symbol) =>
      !symbol.exported && exportedLater.has(symbol.name) ? { ...symbol, exported: true } : symbol,
    ),
    imports: [...imports.values()],
    truncated,
  }
}
