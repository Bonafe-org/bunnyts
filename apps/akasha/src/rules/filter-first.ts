/** Stops at the first match where `filter(…)[0]` would look at every element. */
import ts from "typescript"
import { rangeOf } from "../analysis/tree.ts"
import type { Rule, RuleMatch } from "./rule.ts"
import { DECLARED_TYPES, DENSE_ARRAYS, isArray, methodCall, readCallback, walk } from "./syntax.ts"

/** The array in `array[0]` or `array.at(0)`. */
function firstElementOf(node: ts.Node): ts.Expression | undefined {
  const isZero = (e: ts.Expression | undefined): boolean =>
    e !== undefined && ts.isNumericLiteral(e) && e.text === "0"
  if (ts.isElementAccessExpression(node) && node.questionDotToken === undefined) {
    return isZero(node.argumentExpression) ? node.expression : undefined
  }
  const at = methodCall(node, "at")
  return at !== undefined && isZero(at.args[0]) ? at.receiver : undefined
}

export const filterFirst: Rule = {
  id: "array/filter-first",
  description: "Uses find where filter(…)[0] keeps only the first match.",
  languages: ["typescript", "javascript"],
  category: "algorithm",
  preconditions: [
    "The callback is an inline arrow function whose body is one expression without side effects.",
  ],
  constraints: [DENSE_ARRAYS, DECLARED_TYPES],
  validation: "Same element, by identity of its content, for generated inputs.",
  find(context) {
    const matches: RuleMatch[] = []
    walk(context, (node) => {
      const filtered = firstElementOf(node)
      const call = filtered === undefined ? undefined : methodCall(filtered, "filter")
      const [callback] = call?.args ?? []
      if (call === undefined || callback === undefined || call.args.length !== 1) return
      if (readCallback(context, callback, 2) === undefined) return
      if (!isArray(context.checker, call.receiver)) return
      const { source } = context
      matches.push({
        range: rangeOf(source, node),
        summary: "filter visits every element although only the first match is used",
        forms: [
          {
            id: "find",
            edits: [
              {
                start: node.getStart(source),
                end: node.getEnd(),
                text: `${call.receiver.getText(source)}.find(${callback.getText(source)})`,
              },
            ],
          },
        ],
      })
    })
    return matches
  },
}
