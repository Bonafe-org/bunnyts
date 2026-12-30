/** EXP-0005 engine: the TypeScript language service's own rename, applied as text edits. */

import ts from "typescript"
import { isOurs, newName, newSpecifier } from "./names.ts"

type Edit = readonly [start: number, end: number, text: string]

const files = new Map<string, string>()
for (const file of new Bun.Glob("*.tsx").scanSync({ cwd: "src", absolute: true })) {
  files.set(file.replaceAll("\\", "/"), await Bun.file(file).text())
}

let current = ""
const service = ts.createLanguageService({
  getCompilationSettings: () => ({ noLib: true, noResolve: true, jsx: ts.JsxEmit.Preserve }),
  getScriptFileNames: () => [current],
  getScriptVersion: () => "1",
  getScriptSnapshot: (name) => {
    const text = files.get(name)
    return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text)
  },
  getCurrentDirectory: () => "/",
  getDefaultLibFileName: () => "lib.d.ts",
  fileExists: (name) => files.has(name),
  readFile: (name) => files.get(name),
})

function migrate(name: string): string {
  current = name
  const source = service.getProgram()?.getSourceFile(name)
  if (!source) throw new Error(`cannot parse ${name}`)
  const edits: Edit[] = []
  const names = new Set<string>()

  const specifier = (node: ts.Node | undefined): boolean => {
    if (!node || !ts.isStringLiteralLike(node) || !isOurs(node.text)) return false
    edits.push([node.getStart() + 1, node.end - 1, newSpecifier(node.text)])
    return true
  }
  const rename = (node: ts.Node): void => {
    if (newName(node.getText()) !== node.getText()) {
      edits.push([node.getStart(), node.end, newName(node.getText())])
    }
  }
  const uses = (node: ts.Node): readonly ts.RenameLocation[] =>
    (
      service.findRenameLocations(name, node.getStart(), false, false, {
        providePrefixAndSuffixTextForRename: true,
      }) ?? []
    ).filter((use) => use.textSpan.start !== node.getStart())

  const collect = (node: ts.Node): void => {
    if (ts.isIdentifier(node)) names.add(node.text)
    ts.forEachChild(node, collect)
  }
  collect(source)

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && specifier(node.moduleSpecifier)) {
      const bindings = node.importClause?.namedBindings
      if (bindings && ts.isNamespaceImport(bindings)) {
        for (const use of uses(bindings.name)) {
          // Not in TypeScript's public types, but every codemod tool uses it.
          const token = (
            ts as unknown as { getTokenAtPosition(file: ts.SourceFile, position: number): ts.Node }
          ).getTokenAtPosition(source, use.textSpan.start)
          if (ts.isPropertyAccessExpression(token.parent)) rename(token.parent.name)
          if (ts.isQualifiedName(token.parent)) rename(token.parent.right)
        }
      }
      if (bindings && ts.isNamedImports(bindings)) {
        for (const element of bindings.elements) {
          const imported = element.propertyName ?? element.name
          const from = imported.getText()
          const to = newName(from)
          if (to === from) continue
          if (element.propertyName || names.has(to)) {
            const text = element.propertyName ? to : `${to} as ${from}`
            edits.push([imported.getStart(), imported.end, text])
            continue
          }
          edits.push([imported.getStart(), imported.end, to])
          for (const { textSpan, prefixText = "", suffixText = "" } of uses(element.name)) {
            const end = textSpan.start + textSpan.length
            edits.push([textSpan.start, end, `${prefixText}${to}${suffixText}`])
          }
        }
      }
    }
    if (ts.isExportDeclaration(node) && specifier(node.moduleSpecifier)) {
      if (node.exportClause && ts.isNamedExports(node.exportClause)) {
        for (const { propertyName, name: exported } of node.exportClause.elements) {
          const local = propertyName ?? exported
          const to = newName(local.getText())
          if (to === local.getText()) continue
          const text = propertyName ? to : `${to} as ${exported.getText()}`
          edits.push([local.getStart(), local.end, text])
        }
      }
    }
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      specifier(node.arguments[0])
    }
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      if (specifier(node.argument.literal) && node.qualifier) rename(node.qualifier)
    }
    if (ts.isModuleDeclaration(node)) specifier(node.name)
    ts.forEachChild(node, visit)
  }
  visit(source)

  let text = files.get(name) ?? ""
  for (const [start, end, replacement] of edits.sort((a, b) => b[0] - a[0])) {
    text = text.slice(0, start) + replacement + text.slice(end)
  }
  return text
}

for (const [name, before] of files) {
  const after = migrate(name)
  if (after !== before) await Bun.write(name, after)
}
