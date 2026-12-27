/** EXP-0005 engine: a rule for `bun lint --fix`, which edits the source text through its scopes. */

import { isOurs, newName, newSpecifier } from "./names.ts"

// Only what this rule touches; the shapes are ESLint's.
interface Node {
  readonly type: string
  readonly range: readonly [number, number]
  readonly parent: Node
  // oxlint-disable-next-line typescript/no-explicit-any
  readonly [key: string]: any
}
interface Variable {
  readonly name: string
  readonly references: readonly { readonly identifier: Node; readonly from: Scope }[]
}
interface Scope {
  readonly set: ReadonlyMap<string, unknown>
  readonly through: readonly { readonly identifier: Node }[]
  readonly upper: Scope | null
}
type Edit = readonly [range: readonly [number, number], text: string]
interface Context {
  readonly sourceCode: {
    readonly scopeManager: { readonly scopes: readonly Scope[] }
    getDeclaredVariables(node: Node): readonly Variable[]
  }
  report(problem: unknown): void
}

/** Whether `name` already means something in the module or where `variable` is used. */
function isTaken(name: string, variable: Variable, scopes: readonly Scope[]): boolean {
  const [outer] = scopes
  if (outer?.through.some((ref) => ref.identifier.name === name)) return true
  return [...variable.references.map((ref) => ref.from), ...scopes.slice(0, 2)].some((from) => {
    for (let scope: Scope | null = from; scope; scope = scope.upper) {
      if (scope.set.has(name)) return true
    }
    return false
  })
}

function create(context: Context) {
  const edits: Edit[] = []
  const { sourceCode } = context

  const source = (node: Node | null | undefined): boolean => {
    if (!node || !isOurs(node.value)) return false
    // Inside the quotes, so the file's quote style stays.
    edits.push([[node.range[0] + 1, node.range[1] - 1], newSpecifier(node.value)])
    return true
  }
  const rename = (id: Node): void => {
    const to = newName(id.name)
    if (to !== id.name) edits.push([id.range, to])
  }

  return {
    ImportDeclaration(node: Node) {
      if (!source(node.source)) return
      const variables = sourceCode.getDeclaredVariables(node)
      for (const specifier of node.specifiers as Node[]) {
        const variable = variables.find((v) => v.name === specifier.local.name)
        if (specifier.type === "ImportNamespaceSpecifier") {
          for (const { identifier } of variable?.references ?? []) {
            const { parent } = identifier
            if (parent.type === "MemberExpression" && !parent.computed) rename(parent.property)
            if (parent.type === "TSQualifiedName") rename(parent.right)
          }
        }
        if (specifier.type !== "ImportSpecifier") continue
        const { imported, local } = specifier
        const to = newName(imported.name)
        if (to === imported.name) continue
        if (imported.range[0] !== local.range[0]) {
          edits.push([imported.range, to])
          continue
        }
        if (!variable || isTaken(to, variable, sourceCode.scopeManager.scopes)) {
          edits.push([imported.range, `${to} as ${local.name}`])
          continue
        }
        edits.push([imported.range, to])
        for (const { identifier } of variable.references) {
          const { parent } = identifier
          const shorthand = parent.type === "Property" && parent.shorthand
          const exported = parent.type === "ExportSpecifier" && parent.exported.name === local.name
          const text = shorthand ? `${local.name}: ${to}` : exported ? `${to} as ${local.name}` : to
          edits.push([identifier.range, text])
        }
      }
    },
    ExportNamedDeclaration(node: Node) {
      if (!source(node.source)) return
      for (const { local, exported } of node.specifiers as Node[]) {
        const to = newName(local.name)
        if (to === local.name) continue
        const same = local.range[0] === exported.range[0]
        edits.push([local.range, same ? `${to} as ${exported.name}` : to])
      }
    },
    ExportAllDeclaration: (node: Node) => void source(node.source),
    ImportExpression: (node: Node) => void source(node.source),
    TSImportType(node: Node) {
      const ours = source(node.source ?? node.argument?.literal ?? node.argument)
      if (ours && node.qualifier?.type === "Identifier") rename(node.qualifier)
    },
    TSModuleDeclaration: (node: Node) => void source(node.id),
    // One report for the file: overlapping fixes would need a pass each, and passes are limited.
    "Program:exit"(node: Node) {
      if (edits.length === 0) return
      // A name used twice by one node (`{ Hyper }`) is visited once per role.
      const unique = [...new Map(edits.map((edit) => [edit[0].join(), edit])).values()]
      context.report({
        node,
        message: "Uses Hyper's names",
        fix: (fixer: { replaceTextRange(range: Edit[0], text: string): unknown }) =>
          unique.map(([range, text]) => fixer.replaceTextRange(range, text)),
      })
    },
  }
}

export default {
  meta: { name: "codemod" },
  rules: { hyper: { meta: { type: "problem", fixable: "code", schema: [] }, create } },
}
