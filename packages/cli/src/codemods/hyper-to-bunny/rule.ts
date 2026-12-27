/**
 * The source half of the Hyper to BunnyTS codemod, as a `bun lint` rule.
 *
 * It finds each import of Hyper and follows what it binds through the file's scopes. It changes
 * nothing itself: the edits are the text of its one report, and `../edits.ts` applies them.
 */

import { posix } from "node:path"
import type { Edit } from "../edits.ts"

export interface RenameOptions {
  /** Import alias before and after. They are equal when a project keeps its own. */
  readonly alias: readonly [from: string, to: string]
  /** Component folder before and after, relative to the project. */
  readonly baseDir: readonly [from: string, to: string]
  /** The project path of each file, by the name it is linted under. */
  readonly paths: Readonly<Record<string, string>>
}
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
interface Context {
  readonly filename: string
  readonly options: readonly [RenameOptions]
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

type Visitor = Readonly<Record<string, (node: Node) => void>>

const newName = (name: string): string =>
  name
    .replaceAll("HYPER", "BUNNY")
    .replaceAll("Hyper", "Bunny")
    .replace(/^hyper/, "bunny")

/** Calls whose first argument is a module: `require("x")`, `mock.module("x")`, `vi.mock("x")`. */
function takesModule(callee: Node): boolean {
  if (callee.type === "Identifier") return callee.name === "require"
  if (callee.type !== "MemberExpression" || callee.computed) return false
  return /^(?:module|mock|unmock|doMock|requireActual|importActual|resolve)$/.test(
    callee.property.name,
  )
}

function create(context: Context): Visitor {
  const edits: Edit[] = []
  const { sourceCode } = context
  const [{ alias, baseDir, paths }] = context.options
  const path = paths[posix.basename(context.filename.replaceAll("\\", "/"))] ?? ""

  /** The specifier after the move, or undefined when it isn't one of Hyper's. */
  const newSpecifier = (specifier: unknown): string | undefined => {
    if (typeof specifier !== "string") return undefined
    if (specifier === "@usehyper/cli") return "@bunnyts/cli"
    if (specifier.startsWith(`${alias[0]}/`)) {
      return `${alias[1]}/${specifier.slice(alias[0].length + 1).replaceAll("hyper", "bunny")}`
    }
    if (!specifier.startsWith(".")) return undefined
    const target = posix.join(posix.dirname(path), specifier)
    if (!target.startsWith(`${baseDir[0]}/`)) return undefined
    const moved = `${baseDir[1]}/${target.slice(baseDir[0].length + 1)}`
    const relative = posix.relative(posix.dirname(path), moved)
    return relative.startsWith(".") ? relative : `./${relative}`
  }

  const replace = (node: Node, text: string): void => {
    edits.push([node.range[0], node.range[1], text])
  }
  const source = (node: Node | null | undefined): boolean => {
    const to = newSpecifier(node?.value)
    if (!node || to === undefined) return false
    // Inside the quotes, so the file's quote style stays.
    if (to !== node.value) edits.push([node.range[0] + 1, node.range[1] - 1, to])
    return true
  }
  const rename = (id: Node): void => {
    const to = newName(id.name)
    if (to !== id.name) replace(id, to)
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
          replace(imported, to)
          continue
        }
        if (!variable || isTaken(to, variable, sourceCode.scopeManager.scopes)) {
          replace(imported, `${to} as ${local.name}`)
          continue
        }
        replace(imported, to)
        for (const { identifier } of variable.references) {
          const { parent } = identifier
          const shorthand = parent.type === "Property" && parent.shorthand
          const exported = parent.type === "ExportSpecifier" && parent.exported.name === local.name
          const text = shorthand ? `${local.name}: ${to}` : exported ? `${to} as ${local.name}` : to
          replace(identifier, text)
        }
      }
    },
    ExportNamedDeclaration(node: Node) {
      if (!source(node.source)) return
      for (const { local, exported } of node.specifiers as Node[]) {
        const to = newName(local.name)
        if (to === local.name) continue
        const same = local.range[0] === exported.range[0]
        replace(local, same ? `${to} as ${exported.name}` : to)
      }
    },
    ExportAllDeclaration: (node: Node) => void source(node.source),
    ImportExpression: (node: Node) => void source(node.source),
    TSImportType(node: Node) {
      const ours = source(node.source ?? node.argument?.literal ?? node.argument)
      if (ours && node.qualifier?.type === "Identifier") rename(node.qualifier)
    },
    TSModuleDeclaration: (node: Node) => void source(node.id),
    CallExpression(node: Node) {
      if (takesModule(node.callee)) source(node.arguments[0])
    },
    "Program:exit"(node: Node) {
      if (edits.length > 0) context.report({ node, message: JSON.stringify(edits) })
    },
  }
}

interface Plugin {
  readonly meta: { readonly name: string }
  readonly rules: Readonly<Record<string, unknown>>
}

const plugin: Plugin = {
  meta: { name: "codemod" },
  rules: { edits: { meta: { type: "problem", schema: false }, create } },
}

export default plugin
