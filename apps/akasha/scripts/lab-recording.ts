/** The shape of the lab's recording. Types only: the website reads the file with them. */
import type {
  AstNode,
  ExperimentRecord,
  FunctionInfo,
  Opportunity,
  Proposal,
  RuleInfo,
} from "../src/contracts/index.ts"

export interface RecordedScenario {
  readonly id: string
  readonly source: string
  readonly function: FunctionInfo
  readonly opportunities: readonly Opportunity[]
  readonly tree: AstNode
  readonly record: ExperimentRecord
  /** Each message of the run, with the milliseconds since it started. */
  readonly progress: readonly { readonly ms: number; readonly message: string }[]
  /** Present when the experiment ended in a change that could be proposed. */
  readonly proposal?: Proposal
}

export interface LabRecording {
  readonly recordedAt: string
  readonly rules: readonly RuleInfo[]
  /** Versions only: where a compiler is installed is nobody's business. */
  readonly compilers: Readonly<Record<"rustc" | "clang" | "blood", string>>
  readonly scenarios: readonly RecordedScenario[]
}
