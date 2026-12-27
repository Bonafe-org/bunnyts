/** `bunny/import-boundaries`: which folders may import which, checked on every import. */

import { posix } from "node:path"
import { type Node, type Rule, child, children, stringValue } from "../ast.ts"

export interface Boundary {
  /** Files the boundary applies to, as globs from the project root. */
  readonly from: string | readonly string[]
  /** What they may not import: globs from the project root, or package names such as `lodash`. */
  readonly deny: string | readonly string[]
  /** Imports that are fine although `deny` covers them. */
  readonly allow?: string | readonly string[]
  /** Files the boundary skips although `from` covers them. */
  readonly except?: string | readonly string[]
  /** Let `import type` through: it leaves nothing in the output. */
  readonly allowTypes?: boolean
  /** Shown after the report. */
  readonly reason?: string
}

const GLOBS = { anyOf: [{ type: "string" }, { type: "array", items: { type: "string" } }] }

function matches(globs: string | readonly string[] | undefined, value: string): boolean {
  if (globs === undefined) return false
  return [globs].flat().some((glob) => new Bun.Glob(glob).match(value))
}

/** The project path a relative import points at, or a package name without its subpath. */
function targets(specifier: string, file: string): readonly string[] {
  if (/^\.{1,2}(?:\/|$)/.test(specifier)) {
    return [posix.join(posix.dirname(file), specifier)]
  }
  const parts = specifier.split("/")
  return [specifier, parts.slice(0, specifier.startsWith("@") ? 2 : 1).join("/")]
}

/** `import type`, or an import whose every name is marked `type`. */
function isTypeOnly(node: Node): boolean {
  if (node.importKind === "type" || node.exportKind === "type") return true
  const names = children(node, "specifiers")
  return names.length > 0 && names.every((n) => n.importKind === "type" || n.exportKind === "type")
}

export const importBoundaries: Rule = {
  meta: {
    type: "problem",
    docs: { description: "Keep folders from importing what they must not" },
    messages: { denied: "{{file}} may not import {{target}}.{{reason}}" },
    schema: [
      {
        type: "object",
        properties: {
          boundaries: {
            type: "array",
            items: {
              type: "object",
              properties: {
                from: GLOBS,
                deny: GLOBS,
                allow: GLOBS,
                except: GLOBS,
                allowTypes: { type: "boolean" },
                reason: { type: "string" },
              },
              required: ["from", "deny"],
              additionalProperties: false,
            },
          },
        },
        required: ["boundaries"],
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const [options] = context.options as readonly [{ readonly boundaries: readonly Boundary[] }?]
    const file = posix.relative(
      context.cwd.replaceAll("\\", "/"),
      context.filename.replaceAll("\\", "/"),
    )
    const active = (options?.boundaries ?? []).filter(
      (b) => matches(b.from, file) && !matches(b.except, file),
    )
    if (active.length === 0) return {}

    const check = (node: Node, source: Node | undefined, typeOnly: boolean): void => {
      const specifier = stringValue(source)
      if (specifier === undefined) return
      const found = targets(specifier, file)
      const broken = active.find(
        (b) =>
          !(typeOnly && b.allowTypes) &&
          found.some((target) => matches(b.deny, target)) &&
          !found.some((target) => matches(b.allow, target)),
      )
      if (!broken) return
      const reason = broken.reason ? ` ${broken.reason}` : ""
      context.report({
        node: source ?? node,
        messageId: "denied",
        data: { file, target: found[0] ?? specifier, reason },
      })
    }
    const declaration = (node: Node) => check(node, child(node, "source"), isTypeOnly(node))
    return {
      ImportDeclaration: declaration,
      ExportNamedDeclaration: declaration,
      ExportAllDeclaration: declaration,
      ImportExpression: (node) => check(node, child(node, "source"), false),
      TSImportType(node) {
        const argument = child(node, "argument")
        check(
          node,
          child(node, "source") ?? (argument && child(argument, "literal")) ?? argument,
          true,
        )
      },
      CallExpression(node) {
        const callee = child(node, "callee")
        if (callee?.type !== "Identifier" || callee.name !== "require") return
        check(node, children(node, "arguments")[0], false)
      },
    }
  },
}
