/** The small part of the ESTree and ESLint plugin shapes these rules use, plus node helpers. */

export interface Node {
  readonly type: string
  readonly parent?: Node | null
  readonly [key: string]: unknown
}

export interface RuleContext {
  /** Absolute path of the file being linted. */
  readonly filename: string
  /** The folder `bun lint` runs in. */
  readonly cwd: string
  /** What follows the severity in `bunfig.toml`. */
  readonly options: readonly unknown[]
  report(problem: {
    readonly node: Node
    readonly messageId: string
    readonly data?: Readonly<Record<string, string>>
  }): void
}

export interface Rule {
  readonly meta: {
    readonly type: "problem" | "suggestion"
    readonly docs: { readonly description: string }
    readonly messages: Readonly<Record<string, string>>
    /** JSON schemas of the options. */
    readonly schema: readonly unknown[]
  }
  create(context: RuleContext): Readonly<Record<string, (node: Node) => void>>
}

function isNode(value: unknown): value is Node {
  return typeof value === "object" && value !== null && "type" in value
}

/** A child node by property name, or undefined when it is absent or not a node. */
export function child(node: Node, key: string): Node | undefined {
  const value = node[key]
  return isNode(value) ? value : undefined
}

/** A list of child nodes by property name. Holes and non-nodes are dropped. */
export function children(node: Node, key: string): readonly Node[] {
  const value = node[key]
  return Array.isArray(value) ? value.filter(isNode) : []
}

/** The text of a string literal or a template literal without expressions. */
export function stringValue(node: Node | undefined): string | undefined {
  if (node?.type === "Literal" && typeof node.value === "string") return node.value
  if (node?.type === "TemplateLiteral" && children(node, "expressions").length === 0) {
    const value = children(node, "quasis")[0]?.value as { readonly cooked?: string } | undefined
    return value?.cooked
  }
  return undefined
}

/** `x` for `x`, `b` for `a.b`, `a?.b`, and `a["b"]`. */
export function lastName(node: Node | undefined): string | undefined {
  if (!node) return undefined
  if (node.type === "Identifier") return node.name as string
  if (node.type === "ChainExpression" || node.type === "TSNonNullExpression") {
    return lastName(child(node, "expression"))
  }
  if (node.type === "MemberExpression") {
    const property = child(node, "property")
    return node.computed ? stringValue(property) : lastName(property)
  }
  return undefined
}

/** Whether the expression reads like a `Headers` object: `headers` or `something.headers`. */
export function isHeaders(node: Node | undefined): boolean {
  return lastName(node)?.toLowerCase().endsWith("headers") ?? false
}

/** Visits every node below `root`, in no particular order. */
export function* descendants(root: Node): Generator<Node> {
  const pending: Node[] = [root]
  while (pending.length > 0) {
    const node = pending.pop() as Node
    yield node
    for (const [key, value] of Object.entries(node)) {
      if (key === "parent") continue
      if (Array.isArray(value)) pending.push(...value.filter(isNode))
      else if (isNode(value)) pending.push(value)
    }
  }
}
