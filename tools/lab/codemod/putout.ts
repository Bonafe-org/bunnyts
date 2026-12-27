/** EXP-0005 engine: a Putout plugin. Putout is loaded from `PUTOUT_DIR`; it isn't a dependency. */

import { join } from "node:path"
import { isOurs, newName, newSpecifier } from "./names.ts"

// Babel's node paths; Putout ships no types for them.
// oxlint-disable-next-line typescript/no-explicit-any
type Path = any

const entry = Bun.resolveSync("putout", join(process.env.PUTOUT_DIR ?? "", "package.json"))
const { default: putout, types } = (await import(entry)) as {
  default: (source: string, options: unknown) => { code: string }
  // oxlint-disable-next-line typescript/no-explicit-any
  types: any
}

const setSource = (node: Path): void => {
  const value = newSpecifier(node.value)
  node.value = value
  node.raw = node.raw?.replace("@hyper/", "@bunnyts/")
  if (node.extra) node.extra = { ...node.extra, raw: node.raw, rawValue: value }
}

function taken(name: string, path: Path, binding: Path): boolean {
  return (
    path.scope.hasBinding(name) ||
    path.scope.hasGlobal(name) ||
    binding.referencePaths.some((use: Path) => use.scope.hasBinding(name))
  )
}

const plugin = {
  report: () => "Uses Hyper's names",
  fix(path: Path) {
    const { node } = path
    if (path.isTSImportType()) {
      setSource(node.source ?? node.argument.literal ?? node.argument)
      if (node.qualifier?.name) node.qualifier.name = newName(node.qualifier.name)
      return
    }
    if (path.isImportExpression()) return setSource(node.source)
    if (path.isCallExpression()) return setSource(node.arguments[0])
    if (path.isTSModuleDeclaration()) return setSource(node.id)
    if (path.isExportNamedDeclaration()) {
      for (const specifier of node.specifiers) {
        specifier.local = types.identifier(newName(specifier.local.name))
      }
    }
    if (path.isImportDeclaration()) {
      for (const specifier of node.specifiers) {
        const binding = path.scope.getBinding(specifier.local.name)
        if (types.isImportNamespaceSpecifier(specifier)) {
          for (const { parent } of binding.referencePaths) {
            const property = parent.property ?? parent.right
            if (property?.name) property.name = newName(property.name)
          }
        }
        if (!types.isImportSpecifier(specifier)) continue
        const from = specifier.imported.name
        const to = newName(from)
        if (to === from) continue
        if (specifier.local.name === from && !taken(to, path, binding)) path.scope.rename(from, to)
        specifier.imported = types.identifier(to)
      }
    }
    setSource(node.source)
  },
  traverse: ({ push }: { push: (path: Path) => void }) => {
    const bySource = (path: Path) => isOurs(path.node.source?.value) && push(path)
    return {
      ImportDeclaration: bySource,
      ExportNamedDeclaration: bySource,
      ExportAllDeclaration: bySource,
      ImportExpression: bySource,
      CallExpression: (path: Path) =>
        path.node.callee.type === "Import" && isOurs(path.node.arguments[0]?.value) && push(path),
      TSImportType: (path: Path) => {
        const { source, argument } = path.node
        if (isOurs((source ?? argument?.literal ?? argument)?.value)) push(path)
      },
      TSModuleDeclaration: (path: Path) => isOurs(path.node.id.value) && push(path),
    }
  },
}

for (const file of new Bun.Glob("*.tsx").scanSync({ cwd: "src", absolute: true })) {
  const before = await Bun.file(file).text()
  const { code } = putout(before, { isTS: true, plugins: [["hyper", plugin]] })
  if (code !== before) await Bun.write(file, code)
}
