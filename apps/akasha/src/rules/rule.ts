/** What a rule is, and the edits it returns. A rule reads code and proposes text; it changes nothing. */
import type ts from "typescript"
import type { FunctionNode } from "../analysis/functions.ts"
import type { RuleInfo, SourceRange, TextEdit } from "../contracts/index.ts"

export interface RuleContext {
  readonly source: ts.SourceFile
  readonly checker: ts.TypeChecker
  readonly fn: FunctionNode
  /** Names that rewrites of this function declare, and the position of the place that does. Shared by all rules, so that any two fit together. */
  readonly declared: Map<string, number>
}

/** One way to rewrite a place. */
export interface RuleForm {
  readonly id: string
  readonly edits: readonly TextEdit[]
}

export interface RuleMatch {
  readonly range: SourceRange
  readonly summary: string
  readonly forms: readonly RuleForm[]
}

export interface Rule extends RuleInfo {
  find(context: RuleContext): RuleMatch[]
}
