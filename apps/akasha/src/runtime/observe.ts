/** Looks at a call's result for what a copy of it would lose: classes, and identity with the arguments. */

const MAX_NODES = 10_000

function children(value: object): [string, unknown][] {
  if (ArrayBuffer.isView(value)) return []
  if (value instanceof Map) {
    return [...value].flatMap(([k, v], i) => [
      [`.key(${i})`, k] as [string, unknown],
      [`.value(${i})`, v] as [string, unknown],
    ])
  }
  if (value instanceof Set) return [...value].map((v, i) => [`.item(${i})`, v])
  return Object.entries(value).map(([key, v]) => [Array.isArray(value) ? `[${key}]` : `.${key}`, v])
}

function walk(root: unknown, path: string, visit: (value: object, path: string) => boolean): void {
  const seen = new Set<object>()
  const queue: [unknown, string][] = [[root, path]]
  for (let i = 0; i < queue.length && i < MAX_NODES; i++) {
    const [value, at] = queue[i]!
    if (typeof value !== "object" || value === null || seen.has(value)) continue
    seen.add(value)
    if (!visit(value, at)) continue
    for (const [step, child] of children(value)) queue.push([child, at + step])
  }
}

/** Every object reachable from the arguments, with where it is. Taken before the call. */
export function indexArguments(args: readonly unknown[]): Map<object, string> {
  const index = new Map<object, string>()
  args.forEach((arg, i) => {
    walk(arg, `argument ${i + 1}`, (value, path) => {
      if (!index.has(value)) index.set(value, path)
      return true
    })
  })
  return index
}

export function describeResult(
  result: unknown,
  argumentsIndex: ReadonlyMap<object, string>,
): { readonly classes: string[]; readonly aliases: string[] } {
  const classes: string[] = []
  const aliases: string[] = []
  walk(result, "result", (value, path) => {
    const source = argumentsIndex.get(value)
    if (source !== undefined) {
      aliases.push(`${path} is ${source}`)
      return false
    }
    const prototype: unknown = Object.getPrototypeOf(value)
    if (prototype !== Object.prototype && prototype !== Array.prototype) {
      const name = prototype === null ? "no class" : value.constructor?.name
      classes.push(`${path}: ${name ?? "unnamed class"}`)
    }
    return true
  })
  return { classes, aliases }
}
