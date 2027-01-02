/** The data Akasha stores, prints and hands to other programs. Types only, except for the version. */

/** Raised when a field changes meaning or goes away. Every record that leaves Akasha carries it. */
export const SCHEMA_VERSION = 1

export type Language = "typescript" | "javascript" | "rust" | "c" | "cpp" | "blood"

/** What runs an implementation. Separate from the language: Rust can be a library or a program. */
export type Backend = "bun" | "ffi" | "wasm" | "process"

/** Where something is in a source file. Lines and columns start at 1, offsets at 0. */
export interface SourceRange {
  readonly start: number
  readonly end: number
  readonly line: number
  readonly column: number
  readonly endLine: number
}

export interface TextEdit {
  readonly start: number
  readonly end: number
  readonly text: string
}

export interface AstNode {
  readonly kind: string
  /** The name, operator or literal that tells this node from others of its kind. */
  readonly label?: string
  readonly range: SourceRange
  readonly children: readonly AstNode[]
}

export interface FunctionInfo {
  /** `path#name`, with the path relative to the project root and forward slashes. */
  readonly id: string
  readonly file: string
  readonly name: string
  readonly exported: boolean
  readonly async: boolean
  readonly signature: string
  readonly range: SourceRange
  /** A hash of the function without comments and layout. */
  readonly shapeHash: string
  /** Ids of functions in the project this one calls. */
  readonly calls: readonly string[]
  /** Names it calls that are not functions of the project. */
  readonly externalCalls: readonly string[]
  /** Why an experiment cannot target it, or absent when one can. */
  readonly notTargetable?: string
}

export type RuleCategory =
  | "fusion"
  | "allocation"
  | "copying"
  | "constant-folding"
  | "string"
  | "data-structure"
  | "algorithm"

/** A place a rule could change, found by reading the code. Nothing about it has been tested. */
export interface Opportunity {
  readonly ruleId: string
  readonly category: RuleCategory
  readonly functionId: string
  readonly range: SourceRange
  readonly summary: string
  /** The different ways the rule can rewrite this place. */
  readonly forms: readonly string[]
}

export interface FileAnalysis {
  readonly file: string
  readonly language: "typescript" | "javascript"
  readonly sourceHash: string
  readonly functions: readonly FunctionInfo[]
  readonly opportunities: readonly Opportunity[]
}

export interface Analysis {
  readonly schemaVersion: typeof SCHEMA_VERSION
  readonly files: readonly FileAnalysis[]
  /** Files that were left out, with the reason. */
  readonly skipped: readonly { readonly file: string; readonly reason: string }[]
}

export type Strategy = "original" | "rule" | "combination" | "hypothesis"

export interface TransformationStep {
  readonly ruleId: string
  readonly form: string
  readonly line: number
  readonly summary: string
}

/** The numeric C interface native and WebAssembly implementations share. */
export type AbiParam = "f64[]" | "i32[]" | "f64" | "i32"
export type AbiReturn = "f64" | "i32"
export interface NativeInterface {
  readonly symbol: string
  readonly params: readonly AbiParam[]
  readonly returns: AbiReturn
}

export interface Candidate {
  /** Derived from the content, so the same implementation always has the same id. */
  readonly id: string
  readonly label: string
  /** The candidate this whole experiment starts from. */
  readonly originalId: string
  readonly sourceHash: string
  readonly sourceLanguage: Language
  readonly implementationLanguage: Language
  readonly backend: Backend
  readonly strategy: Strategy
  readonly generation: number
  readonly parents: readonly string[]
  readonly history: readonly TransformationStep[]
  /** The function's own text, or the whole program for another language. */
  readonly code: string
  readonly interface?: NativeInterface
}

export interface Counterexample {
  readonly input: string
  readonly expected: string
  readonly actual: string
  /** The first place the two differ: a path into the value, or the kind of effect. */
  readonly where: string
}

/**
 * `no-counterexample` means exactly that: these inputs did not tell the two apart.
 * It is never a proof, and no verdict here claims one.
 */
export type Verdict = "no-counterexample" | "refuted" | "inconclusive"

export interface Validation {
  readonly candidateId: string
  readonly verdict: Verdict
  readonly cases: number
  readonly seed: number
  /** What the inputs were limited to. The verdict says nothing outside of it. */
  readonly constraints: readonly string[]
  readonly typeErrors: readonly string[]
  readonly counterexample?: Counterexample
  readonly reason?: string
}

export interface Interval {
  readonly estimate: number
  readonly low: number
  readonly high: number
  readonly confidence: number
}

export interface Environment {
  readonly bun: string
  readonly bunRevision: string
  readonly platform: string
  readonly cpuModel: string
  readonly logicalCpus: number
  readonly memoryGb: number
}

/** All times are medians in nanoseconds for one call. */
export interface CandidateMeasurement {
  readonly candidateId: string
  /** What a caller in Bun pays: converting the arguments, the call, and reading the result. */
  readonly callNs: number
  readonly callsPerSecond: number
  readonly spreadNs: number
  /** The implementation alone, without conversions or transport. Absent when it cannot be told apart. */
  readonly kernelNs?: number
  /** One call through the child process Akasha runs the candidate in. */
  readonly roundTripNs: number
  readonly coldStartMs: number
  readonly cpuNs?: number
  /** Memory taken from the allocator for one call, before any collection. An estimate. */
  readonly allocatedBytes?: number
  /** One value per block, in block order. */
  readonly samples: readonly number[]
  /** Time compared with the original in the same block: -0.25 is a quarter less. */
  readonly relative?: Interval
  readonly runtime: { readonly id: string; readonly version: string }
  readonly artifactHash: string
}

export interface BenchmarkRun {
  readonly id: string
  readonly startedAt: string
  readonly seed: number
  readonly blocks: number
  /** The size given to the input generator, and how many different inputs it made. */
  readonly inputSize: number
  readonly inputPool: number
  readonly environment: Environment
  readonly order: readonly (readonly string[])[]
  readonly measurements: readonly CandidateMeasurement[]
  /** The original measured against itself. Its interval is the noise every claim has to clear. */
  readonly control: Interval
  readonly noisy: boolean
}

export interface Recommendation {
  readonly kind: "adopt" | "keep-original" | "no-decision"
  readonly candidateId?: string
  readonly reason: string
}

export interface GenerationRecord {
  readonly index: number
  readonly candidateIds: readonly string[]
  /** Those that no other candidate beats on both time and memory. */
  readonly frontIds: readonly string[]
  /** Screening medians the selection was made from, so a search can be replayed. */
  readonly screening: Readonly<Record<string, { readonly ns: number; readonly bytes: number }>>
}

export type SearchStrategy = "exhaustive" | "random" | "evolve"
export type ExperimentStatus =
  "planned" | "generating" | "validating" | "measuring" | "completed" | "failed"

export interface ExperimentDefinition {
  readonly file: string
  readonly functionName: string
  readonly sourceHash: string
  readonly seed: number
  readonly strategy: SearchStrategy | "auto"
  readonly maxCandidates: number
  readonly timeBudgetMs: number
  readonly cases: number
  readonly blocks: number
  readonly inputSize: number
  readonly benchmark: boolean
  readonly experimentFile?: string
  /** Hash of the experiment file and every hypothesis, when there are any. */
  readonly extrasHash?: string
}

export interface ExperimentRecord {
  readonly schemaVersion: typeof SCHEMA_VERSION
  readonly id: string
  readonly status: ExperimentStatus
  readonly definition: ExperimentDefinition
  readonly strategyUsed: SearchStrategy
  /** How many combinations the rules allow in this function, the original included. */
  readonly searchSpace: number
  readonly stoppedBecause: "exhausted" | "candidate-budget" | "time-budget" | "converged"
  readonly candidates: readonly Candidate[]
  readonly validations: readonly Validation[]
  readonly generations: readonly GenerationRecord[]
  readonly runs: readonly BenchmarkRun[]
  /** Ids on the time and memory front of the last run. */
  readonly front: readonly string[]
  readonly recommendation: Recommendation
}

export type ProposalState = "validated" | "approved" | "applied" | "rolled-back"

export interface Proposal {
  readonly schemaVersion: typeof SCHEMA_VERSION
  readonly id: string
  readonly experimentId: string
  readonly candidateId: string
  readonly file: string
  readonly beforeHash: string
  readonly afterHash: string
  readonly patchHash: string
  readonly diff: string
  readonly state: ProposalState
  readonly reason: string
}

/** What a rule declares about itself, without its code. */
export interface RuleInfo {
  readonly id: string
  readonly description: string
  readonly languages: readonly ("typescript" | "javascript")[]
  readonly category: RuleCategory
  readonly preconditions: readonly string[]
  readonly constraints: readonly string[]
  readonly validation: string
}
