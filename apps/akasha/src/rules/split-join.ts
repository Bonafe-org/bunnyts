/** Replaces text directly where `split(…).join(…)` goes through an array. */
import ts from "typescript"
import { rangeOf } from "../analysis/tree.ts"
import type { Rule, RuleMatch } from "./rule.ts"
import { DECLARED_TYPES, methodCall, walk } from "./syntax.ts"

export const splitJoin: Rule = {
  id: "string/split-join",
  description: "Uses replaceAll where split and join replace one text with another.",
  languages: ["typescript", "javascript"],
  category: "string",
  preconditions: [
    "Both texts are literals, and the one searched for is not empty.",
    "The replacement has no $, which replaceAll would give a meaning.",
  ],
  constraints: [DECLARED_TYPES],
  validation: "Same text for generated inputs.",
  find(context) {
    const { checker, source } = context
    const matches: RuleMatch[] = []
    walk(context, (node) => {
      const join = methodCall(node, "join")
      const split = join === undefined ? undefined : methodCall(join.receiver, "split")
      if (join === undefined || split === undefined) return
      const [from, ...moreSplit] = split.args
      const [to, ...moreJoin] = join.args
      if (from === undefined || to === undefined || moreSplit.length + moreJoin.length > 0) return
      if (!ts.isStringLiteralLike(from) || !ts.isStringLiteralLike(to)) return
      if (from.text === "" || to.text.includes("$")) return
      const isText = checker.getTypeAtLocation(split.receiver).flags & ts.TypeFlags.StringLike
      if (!isText) return
      const text = `${split.receiver.getText(source)}.replaceAll(${from.getText(source)}, ${to.getText(source)})`
      matches.push({
        range: rangeOf(source, node),
        summary: "split builds an array of pieces only to join them again",
        forms: [
          {
            id: "replace-all",
            edits: [{ start: node.getStart(source), end: node.getEnd(), text }],
          },
        ],
      })
    })
    return matches
  },
}
