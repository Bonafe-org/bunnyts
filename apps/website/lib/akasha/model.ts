/** What the lab's page sends to the browser: the recording, trimmed, with its code already split into tokens. */
import type {
  Backend,
  Counterexample,
  Environment,
  Interval,
  Language,
  Recommendation,
  SourceRange,
  Strategy,
  Verdict,
} from "../../../akasha/src/contracts/index.ts"

/** Each token is its text and the index of its colors in the palette. */
export type CodeText = readonly (readonly (readonly [text: string, color: number])[])[]

export interface TokenColor {
  readonly dark: string
  readonly light: string
}

export interface LabMeasurement {
  readonly callNs: number
  readonly kernelNs?: number
  readonly coldStartMs: number
  readonly allocatedBytes?: number
  readonly relative?: Interval
  readonly samples: readonly number[]
}

export interface LabCandidate {
  readonly id: string
  readonly label: string
  readonly language: Language
  readonly backend: Backend
  readonly strategy: Strategy
  readonly verdict: Verdict
  readonly cases: number
  readonly constraints: readonly string[]
  readonly counterexample?: Counterexample
  readonly reason?: string
  readonly measurement?: LabMeasurement
  readonly onFront: boolean
  readonly code: CodeText
  /** The function as plain JavaScript, when a browser can run it. */
  readonly script?: string
}

export interface LabOpportunity {
  readonly ruleId: string
  readonly summary: string
  readonly range: SourceRange
  readonly description: string
  readonly preconditions: readonly string[]
}

/** A node of the syntax tree, as short as it can be: there are hundreds. */
export interface LabNode {
  readonly kind: string
  readonly label?: string
  readonly start: number
  readonly end: number
  readonly children: readonly LabNode[]
}

export interface LabGeneration {
  readonly candidates: number
  /** The fastest screening median so far, in nanoseconds. */
  readonly bestNs?: number
}

export interface LabScenario {
  readonly id: ScenarioId
  readonly file: string
  readonly functionName: string
  readonly source: CodeText
  readonly opportunities: readonly LabOpportunity[]
  readonly tree: LabNode
  readonly searchSpace: number
  readonly strategy: string
  readonly stoppedBecause: string
  readonly seed: number
  readonly cases: number
  readonly blocks: number
  readonly inputSize: number
  readonly candidates: readonly LabCandidate[]
  readonly generations: readonly LabGeneration[]
  readonly control?: Interval
  readonly noisy: boolean
  readonly recommendation: Recommendation
  readonly progress: readonly { readonly ms: number; readonly message: string }[]
  readonly proposal?: {
    readonly id: string
    readonly diff: string
    readonly reason: string
    readonly after: CodeText
  }
  /** The arguments the "try an input" box starts with, as a JSON array. */
  readonly sampleInput: string
}

export interface LabData {
  readonly recordedAt: string
  readonly environment: Environment
  readonly compilers: Readonly<Record<"rustc" | "clang" | "blood", string>>
  readonly palette: readonly TokenColor[]
  readonly scenarios: readonly LabScenario[]
}

export const SCENARIO_IDS = [
  "adult-names",
  "age-by-name",
  "shared-tags",
  "order-report",
  "days-to-ms",
  "sum-squares",
] as const
export type ScenarioId = (typeof SCENARIO_IDS)[number]

export const VIEWS = ["playground", "tree", "experiment", "polyglot", "refactoring"] as const
export type View = (typeof VIEWS)[number]

export const PIPELINE = ["analyze", "generate", "validate", "measure", "decide", "propose"] as const
export type PipelineStep = (typeof PIPELINE)[number]
