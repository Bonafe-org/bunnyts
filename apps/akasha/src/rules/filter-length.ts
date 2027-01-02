/** Counts matches without building the array `filter` would return. */
import ts from "typescript"
import { rangeOf } from "../analysis/tree.ts"
import type { Rule, RuleForm, RuleMatch } from "./rule.ts"
import {
  DECLARED_TYPES,
  DENSE_ARRAYS,
  freshNames,
  isArray,
  methodCall,
  placeOf,
  readCallback,
  renderBody,
  usesParam,
  walk,
} from "./syntax.ts"

export const filterLength: Rule = {
  id: "array/filter-length",
  description: "Counts with a number where filter(…).length builds an array to measure it.",
  languages: ["typescript", "javascript"],
  category: "allocation",
  preconditions: [
    "The callback is an inline arrow function whose body is one expression without side effects.",
  ],
  constraints: [DENSE_ARRAYS, DECLARED_TYPES],
  validation: "Same number for generated inputs.",
  find(context) {
    const matches: RuleMatch[] = []
    walk(context, (node) => {
      if (!ts.isPropertyAccessExpression(node) || node.name.text !== "length") return
      const call = methodCall(node.expression, "filter")
      if (call === undefined || call.args.length !== 1) return
      const callback = readCallback(context, call.args[0], 2)
      if (callback === undefined || !isArray(context.checker, call.receiver)) return

      const fresh = freshNames(context)
      const count = fresh.declare("count", node)
      const item = fresh("item")
      const index = fresh("index")
      const array = call.receiver.getText(context.source)
      const body = renderBody(context, callback, [item, index])
      const indexed = usesParam(context, callback, 1)
      const params = indexed ? `${count}, ${item}, ${index}` : `${count}, ${item}`
      const forms: RuleForm[] = [
        {
          id: "reduce",
          edits: [
            {
              start: node.getStart(context.source),
              end: node.getEnd(),
              text: `${array}.reduce((${params}) => (${body} ? ${count} + 1 : ${count}), 0)`,
            },
          ],
        },
      ]
      const place = placeOf(context, node)
      if (place !== undefined && !indexed) {
        const lines = [
          `let ${count} = 0`,
          `for (const ${item} of ${array}) {`,
          `\tif (${body}) ${count}++`,
          "}",
        ]
        forms.push({ id: "for-of", edits: [place.write(lines, count)] })
      }
      matches.push({
        range: rangeOf(context.source, node),
        summary: "filter builds an array only to read its length",
        forms,
      })
    })
    return matches
  },
}
