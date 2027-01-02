/** Turns a chain of `map` and `filter` calls into one loop that builds no arrays in between. */
import ts from "typescript"
import { rangeOf } from "../analysis/tree.ts"
import type { Rule, RuleContext, RuleForm, RuleMatch } from "./rule.ts"
import {
  type Callback,
  DECLARED_TYPES,
  DENSE_ARRAYS,
  freshNames,
  isArray,
  isTypeScript,
  methodCall,
  placeOf,
  readCallback,
  renderBody,
  typeText,
  unwrap,
  usesParam,
  walk,
} from "./syntax.ts"

interface Step {
  readonly kind: "map" | "filter"
  readonly callback: Callback
}

/** The steps of a chain in the order they run, and the array it starts from. */
function readChain(
  context: RuleContext,
  last: ts.Expression,
): { readonly start: ts.Expression; readonly steps: readonly Step[] } | undefined {
  const steps: Step[] = []
  let node = unwrap(last)
  for (;;) {
    const map = methodCall(node, "map")
    const call = map ?? methodCall(node, "filter")
    if (call === undefined) break
    const callback = call.args.length === 1 ? readCallback(context, call.args[0], 2) : undefined
    if (callback === undefined || !isArray(context.checker, call.receiver)) break
    steps.unshift({ kind: map === undefined ? "filter" : "map", callback })
    node = unwrap(call.receiver)
  }
  return steps.length >= 2 ? { start: node, steps } : undefined
}

function loop(
  context: RuleContext,
  chain: { readonly start: ts.Expression; readonly steps: readonly Step[] },
  form: "for-of" | "indexed",
  call: ts.Expression,
): RuleForm | undefined {
  const place = placeOf(context, call)
  if (place === undefined) return undefined
  const { source, checker } = context
  const typed = isTypeScript(source)
  const fresh = freshNames(context)
  const result = place.name ?? fresh.declare("result", call)
  const index = fresh("index")

  let annotation = ""
  if (typed) {
    const text = place.annotation ?? typeText(context, checker.getTypeAtLocation(call))
    if (text === undefined) return undefined
    annotation = `: ${text}`
  }

  const lines: string[] = []
  let array = chain.start.getText(source)
  const first = fresh("item")
  lines.push(`const ${result}${annotation} = []`)
  if (form === "indexed") {
    if (!ts.isIdentifier(chain.start)) {
      const name = fresh("source")
      lines.push(`const ${name} = ${array}`)
      array = name
    }
    lines.push(`for (let ${index} = 0; ${index} < ${array}.length; ${index}++) {`)
    lines.push(`\tconst ${first} = ${array}[${index}]${typed ? "!" : ""}`)
  } else lines.push(`for (const ${first} of ${array}) {`)

  let value = first
  let filtered = false
  for (const [i, step] of chain.steps.entries()) {
    // After a filter, a callback's index counts what passed. Nothing here keeps that count.
    if (usesParam(context, step.callback, 1) && (filtered || form === "for-of")) return undefined
    const body = renderBody(context, step.callback, [value, index])
    const isLast = i === chain.steps.length - 1
    if (step.kind === "filter") {
      filtered = true
      lines.push(isLast ? `\tif (${body}) ${result}.push(${value})` : `\tif (!(${body})) continue`)
    } else if (isLast) lines.push(`\t${result}.push(${body})`)
    else {
      value = fresh("mapped")
      lines.push(`\tconst ${value} = ${body}`)
    }
  }
  lines.push("}")
  return { id: form, edits: [place.write(lines, result)] }
}

export const fuseMapFilter: Rule = {
  id: "array/fuse-map-filter",
  description: "Runs a chain of map and filter as one loop.",
  languages: ["typescript", "javascript"],
  category: "fusion",
  preconditions: [
    "Every callback is an inline arrow function whose body is one expression without side effects.",
    "No callback reads its third argument, or an index after a filter.",
  ],
  constraints: [DENSE_ARRAYS, DECLARED_TYPES],
  validation: "Same array for generated inputs, arguments left alone, same exported type.",
  find(context) {
    const matches: RuleMatch[] = []
    walk(context, (node) => {
      if (!ts.isCallExpression(node)) return
      const parent = node.parent
      if (ts.isPropertyAccessExpression(parent) && /^(?:map|filter)$/.test(parent.name.text)) return
      const chain = readChain(context, node)
      if (chain === undefined) return
      const forms = (["for-of", "indexed"] as const)
        .map((form) => loop(context, chain, form, node))
        .filter((form) => form !== undefined)
      if (forms.length === 0) return
      const names = chain.steps.map((s) => s.kind).join(" and ")
      matches.push({
        range: rangeOf(context.source, node),
        summary: `${names} each build an array; one loop builds only the last`,
        forms,
      })
    })
    return matches
  },
}
